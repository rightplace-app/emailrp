import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { useAtomValue, useSetAtom, useAtom } from "jotai";
import { invoke } from "./lib/host";
import { callEmail } from "./lib/emailMethods";
import { Reply, ReplyAll, Forward, Archive, Trash2, Sun, Moon, Mail, Download, Paperclip, MessageSquare, List, CalendarDays, Users, ArrowDownUp, FileText, Code, LayoutGrid, File, ImageIcon, Link2, GripVertical, ArrowLeft, FolderInput, Tag as TagIcon, Inbox, ChevronDown, FileSpreadsheet, FileArchive, Pin, PinOff } from "lucide-react";
import { ctxAttrs } from "./lib/contextAnchor";
import { parseInertHtml } from "./lib/inertHtml";
import {
  LoadingSpinner,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  ResizeHandle,
  useResize,
  useConfirm,
  SegmentedToggle,
} from "@rightplace/ui";
import { emailCtx } from "./lib/host";

const openUrl = async (url: string) => { await emailCtx().sdk.openExternal?.(url); };
import { useEmailStore, type Message, type MessageBody, type Attachment, type AttachmentPart, type Tag } from "./stores/emailStore";
import {
  selectedMessageIdAtom,
  selectedMailboxIdAtom,
  selectedAccountIdAtom,
  selectedThreadIdAtom,
  emailFooterStatusAtom,
  emailListFilterAtom,
  emailViewModeAtom,
  emailPeopleFilterAtom,
  emailCalendarHeightAtom,
  emailCalendarBodyPosAtom,
  emailContentTabAtom,
  projectEmailThreadsAtom,
} from "./stores/emailAtoms";
import { isLightModeAtom } from "./lib/theme";
import { uiStore } from "../settings/desktopPreferences";
import {
  decodeMimeHeader,
  senderName,
  getAvatarStyle,
  parseAddressArray,
  EmailAvatar,
} from "./lib/emailUtils";
import { useEmailShortcuts } from "./hooks/useEmailShortcuts";
import { useEmailDragOut, type EmailAttachmentDragItem } from "./hooks/useEmailDragOut";
import { emailBodyThemePalette } from "./lib/emailBodyTheme";
import { CodeEditor, setupMonacoWorkers } from "@rightplace/code-editor";
import type { FileNode } from "@rightplace/file-navigator";
import { useOpenCompose } from "./hooks/useOpenCompose";

setupMonacoWorkers();

// ── Helpers ────────────────────────────────────────────────────────

function formatFullDate(dateStr: string | null): string {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString([], {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function formatShortDate(dateStr: string | null): string {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString([], {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function parseAddresses(raw: string | null): string {
  if (!raw) return "";
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.join(", ") : raw;
  } catch {
    return raw;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  if (bytes > 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Opens an image address from an email in the system browser. Only web
 *  addresses are opened (security audit A-21); Core applies the same rule. */
function openImageAddress(url: string) {
  if (!/^https?:\/\//i.test(url)) return;
  void invoke("cmd_page_open_external", { url }).catch(() => {});
}

// Sentinel for "body load completed but no content available" — prevents
// the loading spinner from showing forever when getMessageBody returns null.

const EMPTY_BODY: MessageBody = { messageId: 0, bodyText: null, bodyHtml: null, rawHeaders: null };

/** True when a MessageBody has actual displayable content. */
function hasBodyContent(body: MessageBody | null): boolean {
  return body !== null && (body.bodyHtml !== null || body.bodyText !== null);
}

// Browse | Agent | Settings tabs in the subject bar.
// Flip to false to hide them (viewer then stays on "browse").
// The host's Resource tabs carry Settings and Agent for an Email Applet.
const SHOW_VIEW_TABS = false;

const FETCH_BODY_MAX_RETRIES = 3;

/** Retry body fetch with backoff (1s, 2s, 3s). Throws after all attempts fail. */
async function fetchBodyWithRetry(
  fetchBody: (messageId: number, mailboxId: number, uid: number) => Promise<Message>,
  messageId: number,
  mailboxId: number,
  uid: number,
): Promise<Message> {
  for (let attempt = 0; attempt < FETCH_BODY_MAX_RETRIES; attempt++) {
    try {
      return await fetchBody(messageId, mailboxId, uid);
    } catch (err) {
      if (attempt < FETCH_BODY_MAX_RETRIES - 1) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      } else {
        throw err;
      }
    }
  }
  throw new Error("fetchBodyWithRetry: unreachable");
}


function stripScripts(html: string): string {
  return html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script\s*>/gi, "");
}

/** Strip quoted replies from email HTML so thread view shows only the
 *  author's own content (conversation-style, like Gmail's thread view).
 *  Parses inertly (never in the main document, audit A-03), removes quoted
 *  sections, then returns the cleaned HTML string. */
function stripQuotedHtml(html: string): string {
  const template = parseInertHtml(html);
  const el = template.content;

  function isRemoved(node: Node): boolean {
    let cur = node.parentElement;
    while (cur) {
      if ((cur as any).__rpRemoved) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  function markAndRemove(...nodes: Node[]) {
    for (const n of nodes) {
      (n as any).__rpRemoved = true;
      n.parentNode?.removeChild(n);
    }
  }

  // ── 1. Gmail — .gmail_quote wrapper divs ──
  el.querySelectorAll(".gmail_quote").forEach((gq) => {
    if (isRemoved(gq)) return;
    if (gq.tagName === "BLOCKQUOTE") return;
    markAndRemove(gq);
  });

  // ── 2. Outlook — #appendonsend, #divRplyFwdMsg ──
  for (const id of ["appendonsend", "divRplyFwdMsg"]) {
    const sep = el.querySelector(`#${id}`);
    if (!sep || isRemoved(sep)) continue;
    const nodes: Node[] = [];
    let cursor: Node | null = sep;
    while (cursor) {
      nodes.push(cursor);
      cursor = cursor.nextSibling;
    }
    if (nodes.length > 0) markAndRemove(...nodes);
  }

  // ── 3. "On … wrote:" / localized pattern + <blockquote> ──
  el.querySelectorAll("blockquote").forEach((bq) => {
    if (isRemoved(bq)) return;
    let prev: Node | null = bq.previousSibling;
    while (prev && prev.nodeType === 3 && (prev.textContent || "").trim() === "") {
      prev = prev.previousSibling;
    }
    if (prev && prev.nodeType === 1) {
      const text = (prev as Element).textContent || "";
      if (/\bwrote:\s*$/i.test(text) || /<[^>]+@[^>]+>[^:]*:\s*$/.test(text)) {
        markAndRemove(prev, bq);
      }
    }
  });

  // ── 4. Catch-all — remaining direct-child blockquotes with prior content ──
  Array.from(el.children).forEach((child) => {
    if (child.tagName !== "BLOCKQUOTE" || isRemoved(child)) return;
    let hasPriorContent = false;
    let node: Node | null = child.previousSibling;
    while (node) {
      if (node.nodeType === 1) {
        const tag = (node as Element).tagName;
        if (tag !== "BR" && tag !== "HR") {
          hasPriorContent = true;
          break;
        }
      } else if (node.nodeType === 3 && (node.textContent || "").trim() !== "") {
        hasPriorContent = true;
        break;
      }
      node = node.previousSibling;
    }
    if (hasPriorContent) markAndRemove(child);
  });

  // ── 5. Clean up trailing <br> and whitespace left behind ──
  while (el.lastChild) {
    const last = el.lastChild;
    if (last.nodeType === 1 && (last as Element).tagName === "BR") {
      el.removeChild(last);
    } else if (last.nodeType === 3 && (last.textContent || "").trim() === "") {
      el.removeChild(last);
    } else {
      break;
    }
  }

  return template.innerHTML;
}

/** Strip quoted content from plain text emails for thread view.
 *  Removes "On ... wrote:" attribution lines and all subsequent `>` quoted lines. */
function stripQuotedText(text: string): string {
  const lines = text.split("\n");
  let cutIndex = lines.length;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    // "On <date> <name> wrote:" pattern (English + common variants)
    if (/^On .+ wrote:\s*$/.test(line) || /^>.+:\s*$/.test(line) && /<[^>]+@[^>]+>/.test(line)) {
      // Check if next non-empty lines are quoted (start with >)
      let j = i + 1;
      while (j < lines.length && lines[j].trim() === "") j++;
      if (j < lines.length && lines[j].trimStart().startsWith(">")) {
        cutIndex = i;
        break;
      }
    }
    // Block of lines starting with > after real content
    if (line.startsWith(">") && i > 0) {
      // Check if there was real content before this
      let hasContent = false;
      for (let k = 0; k < i; k++) {
        if (lines[k].trim() !== "" && !lines[k].trim().startsWith(">")) {
          hasContent = true;
          break;
        }
      }
      if (hasContent) {
        cutIndex = i;
        break;
      }
    }
  }

  // Trim trailing blank lines
  let end = cutIndex;
  while (end > 0 && lines[end - 1].trim() === "") end--;

  return lines.slice(0, end).join("\n");
}

// ── Remote image resolution (Path B) ─────────────────────────────────
//
// Email bodies render inside a sandboxed `srcDoc` iframe, which inherits the
// host CSP `img-src` (no remote `https:`/`http:`). Rather than weaken the
// app-wide CSP, we route each remote image through the host's remote-media
// cache: the host downloads the bytes and serves them from an `rpresource://`
// URL the CSP already allows. Only the URL changes — layout is preserved.
// Covers `<img src>`, `background=` attributes, and CSS `url(...)`.

const IMG_SRC_RE = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const BG_ATTR_RE = /\bbackground\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const CSS_URL_RE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/gi;

function decodeEntities(s: string): string {
  if (!s.includes("&")) return s;
  const el = document.createElement("textarea");
  el.innerHTML = s;
  return el.value;
}

function collectRemoteImages(html: string): { raw: string; url: string }[] {
  const out: { raw: string; url: string }[] = [];
  const seen = new Set<string>();
  const push = (rawIn: string | undefined) => {
    const raw = (rawIn ?? "").trim();
    if (!raw || seen.has(raw)) return;
    const url = decodeEntities(raw);
    if (!/^https?:\/\//i.test(url)) return;
    seen.add(raw);
    out.push({ raw, url });
  };
  for (const re of [IMG_SRC_RE, BG_ATTR_RE]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) push(m[1] ?? m[2]);
  }
  CSS_URL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = CSS_URL_RE.exec(html)) !== null) push(m[1] ?? m[2] ?? m[3]);
  return out;
}

function rewriteRemoteImages(html: string, map: Map<string, string>): string {
  if (map.size === 0) return html;
  let out = html;
  for (const [raw, local] of map) {
    out = out
      .split(`"${raw}"`).join(`"${local}"`)
      .split(`'${raw}'`).join(`'${local}'`)
      .split(`(${raw})`).join(`(${local})`);
  }
  return out;
}

/** Body HTML exactly as embedded (scripts/quotes stripped), BEFORE image
 *  rewriting — shared by the image scanner and buildSrcdoc so keys match. */
function prepareBodyHtml(body: MessageBody | null, stripQuotes: boolean): string {
  let rawHtml: string;
  if (body?.bodyHtml) {
    rawHtml = body.bodyHtml;
  } else {
    const text = body?.bodyText || "";
    const cleaned = stripQuotes ? stripQuotedText(text) : text;
    rawHtml = `<pre style="font-family:system-ui,sans-serif;white-space:pre-wrap;font-size:13px;">${escapeHtml(cleaned)}</pre>`;
  }
  const sanitized = stripScripts(rawHtml);
  return stripQuotes && body?.bodyHtml ? stripQuotedHtml(sanitized) : sanitized;
}

// 1x1 transparent GIF — stands in for a remote image that hasn't been cached
// yet, so the first paint never fires a CSP-blocked network request. data: is
// allowed by the host CSP. Replaced with the rpresource:// URL once acquired.
const TRANSPARENT_PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

function buildSrcdoc(body: MessageBody | null, isDark: boolean, stripQuotes = false, imageMap?: Map<string, string>): string {
  const dequoted = prepareBodyHtml(body, stripQuotes);
  let html = dequoted;
  if (imageMap) {
    // Resolved remote images → cached rpresource:// URL.
    html = rewriteRemoteImages(html, imageMap);
    // Any still-remote (not yet acquired) image → transparent placeholder, so
    // the first paint shows blank space instead of a CSP-blocked broken image.
    const pending = collectRemoteImages(html);
    if (pending.length > 0) {
      html = rewriteRemoteImages(html, new Map(pending.map(({ raw }) => [raw, TRANSPARENT_PIXEL])));
    }
  }

  const { foreground, background, mutedForeground, border, link } = emailBodyThemePalette(isDark);

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  html, body { height: auto !important; min-height: 0 !important; overflow: visible !important; }
  body {
    margin: 0;
    padding: 20px 24px;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 14px;
    color: ${foreground};
    background: ${background};
    line-height: 1.6;
    word-wrap: break-word;
    overflow-wrap: break-word;
  }
  a { color: ${link}; }
  img { max-width: 100%; }
  blockquote {
    border-left: 3px solid ${border};
    padding-left: 14px;
    margin-left: 0;
    color: ${mutedForeground};
  }
  table { max-width: 100%; }
  pre { white-space: pre-wrap; word-wrap: break-word; }
</style>
</head>
<body>${html}</body>
</html>`;
}

const EMPTY_IMG_MAP: Map<string, string> = new Map();

/** Resolve a body's remote image URLs to cached `rpresource://` URLs via the
 *  host remote-media cache. Empty until acquisition completes, and empty
 *  forever for bodies with no remote images (text/cid:/data: fast path). */
function useResolvedBodyImages(preparedHtml: string, resourceId: string): Map<string, string> {
  const [map, setMap] = useState<Map<string, string>>(EMPTY_IMG_MAP);
  useEffect(() => {
    const imgs = preparedHtml ? collectRemoteImages(preparedHtml) : [];
    console.log("[email-img] scan", {
      resourceId,
      htmlLen: preparedHtml.length,
      imgTags: (preparedHtml.match(/<img\b/gi) ?? []).length,
      hasBackground: /background\s*=|background-image\s*:|url\(/i.test(preparedHtml),
      remoteFound: imgs.length,
    });
    if (imgs.length === 0) {
      setMap(EMPTY_IMG_MAP);
      return;
    }
    let cancelled = false;
    (async () => {
      const resolved = new Map<string, string>();
      await Promise.all(
        imgs.map(async ({ raw, url }) => {
          try {
            const r = await invoke<{ status: string; local_url?: string; error_code?: string }>("cmd_remote_media_acquire", {
              appletId: "rightplace.host",
              resourceId,
              url,
            });
            if (r.status === "ok" && r.local_url) resolved.set(raw, r.local_url);
            else console.warn("[email-img] acquire not ok", { url, status: r.status, error_code: r.error_code });
          } catch (e) {
            console.warn("[email-img] acquire threw", { url, error: String(e) });
          }
        }),
      );
      console.log("[email-img] resolved", { found: imgs.length, resolved: resolved.size });
      if (!cancelled) setMap(resolved);
    })();
    return () => {
      cancelled = true;
    };
  }, [preparedHtml, resourceId]);
  return map;
}

/** Attachment-panel analogue of useResolvedBodyImages: resolve a set of remote
 *  image URLs (each scoped to its owning message id, so the host remote-media
 *  cache is shared with the body) to `rpresource://` URLs the CSP allows.
 *  Unresolved URLs fall back to a transparent placeholder — never the raw
 *  remote URL, which the host CSP `img-src` blocks. */
function useResolvedAttachmentImages(
  imgs: { url: string; resourceId: string }[],
): Map<string, string> {
  const [map, setMap] = useState<Map<string, string>>(EMPTY_IMG_MAP);
  // Full (resourceId,url) set as a single stable key for the effect dep.
  const key = imgs.map((i) => `${i.resourceId} ${i.url}`).join("\n");
  useEffect(() => {
    if (imgs.length === 0) {
      setMap(EMPTY_IMG_MAP);
      return;
    }
    let cancelled = false;
    (async () => {
      const resolved = new Map<string, string>();
      await Promise.all(
        imgs.map(async ({ url, resourceId }) => {
          try {
            const r = await invoke<{ status: string; local_url?: string }>(
              "cmd_remote_media_acquire",
              { appletId: "rightplace.host", resourceId, url },
            );
            if (r.status === "ok" && r.local_url) resolved.set(url, r.local_url);
          } catch {
            // best-effort: leave unresolved → transparent placeholder
          }
        }),
      );
      if (!cancelled) setMap(resolved);
    })();
    return () => {
      cancelled = true;
    };
    // `key` captures the full url+resourceId set; imgs is read inside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return map;
}

/** buildSrcdoc + remote-image resolution. Re-renders once cached image URLs
 *  land, swapping each remote image URL for its `rpresource://` copy. */
function useEmailSrcdoc(body: MessageBody | null, isDark: boolean, stripQuotes: boolean, resourceId: string): string {
  const preparedHtml = useMemo(() => prepareBodyHtml(body, stripQuotes), [body, stripQuotes]);
  const imageMap = useResolvedBodyImages(preparedHtml, resourceId);
  return useMemo(
    () => buildSrcdoc(body, isDark, stripQuotes, imageMap),
    [body, isDark, stripQuotes, imageMap],
  );
}

// ── Content tab dropdown + back bar ─────────────────────────────────

type EmailContentTabValue = "body" | "attachment" | "code";

const CONTENT_TAB_META: Record<EmailContentTabValue, { label: string; Icon: typeof FileText }> = {
  body: { label: "Body", Icon: FileText },
  attachment: { label: "Attachment", Icon: Paperclip },
  code: { label: "Code", Icon: Code },
};

/** Dropdown replacing the Body | Attachment | Code segmented tabs. */
function ContentTabDropdown({
  value,
  onChange,
  attachmentCount,
}: {
  value: EmailContentTabValue;
  onChange: (t: EmailContentTabValue) => void;
  attachmentCount: number;
}) {
  const { label, Icon } = CONTENT_TAB_META[value];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="comp-email-message-viewer__content-tabs flex items-center gap-1 px-2 h-5 rounded-md border border-border/50 text-foreground/70 hover:text-foreground hover:bg-foreground/5"
          title="Switch view"
        >
          <Icon size={11} />
          <span>{label}</span>
          {value === "attachment" && attachmentCount > 0 && (
            <span className="comp-email-message-viewer__content-tab-badge ml-0.5 min-w-[15px] h-3.5 px-1 rounded-full bg-foreground/15 text-[10px] tabular-nums flex items-center justify-center">
              {attachmentCount}
            </span>
          )}
          <ChevronDown size={11} className="opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="comp-email-message-viewer__content-tab-menu">
        {(Object.keys(CONTENT_TAB_META) as EmailContentTabValue[]).map((tab) => {
          const TabIcon = CONTENT_TAB_META[tab].Icon;
          return (
            <DropdownMenuItem
              key={tab}
              onClick={() => onChange(tab)}
              className="comp-email-message-viewer__content-tab-item flex items-center gap-2"
            >
              <TabIcon size={13} />
              <span className="flex-1">{CONTENT_TAB_META[tab].label}</span>
              {tab === "attachment" && attachmentCount > 0 && (
                <span className="min-w-[15px] h-3.5 px-1 rounded-full bg-foreground/15 text-[10px] tabular-nums flex items-center justify-center">
                  {attachmentCount}
                </span>
              )}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Top bar shown in the Attachment / Code views with a button back to Body. */
function BackToEmailBar({ onBack, label }: { onBack: () => void; label: string }) {
  return (
    <div
      className="comp-email-message-viewer__back-bar shrink-0 flex items-center gap-2 px-2.5 border-b-[0.5px] border-border"
      style={{ height: "var(--toolbar-height)" }}
    >
      <button
        onClick={onBack}
        className="comp-email-message-viewer__back-to-email flex items-center gap-1 px-2 py-1 rounded-md text-foreground/70 hover:text-foreground hover:bg-foreground/5"
      >
        <ArrowLeft size={12} />
        <span>Back to email</span>
      </button>
      <span className="comp-email-message-viewer__back-bar-title text-foreground/40">{label}</span>
    </div>
  );
}

// ── Inline message attachments (shown under the body, Spark-style) ──

/** Pick a file-type glyph + accent tint for an attachment. */
function attachmentVisual(
  mime: string,
  filename: string | null,
): { Icon: typeof File; tint: string } {
  const m = (mime || "").toLowerCase();
  const ext = (filename || "").toLowerCase().split(".").pop() || "";
  if (m.startsWith("image/")) return { Icon: ImageIcon, tint: "text-sky-500" };
  if (m === "application/pdf" || ext === "pdf") return { Icon: FileText, tint: "text-red-500" };
  if (m.includes("spreadsheet") || ["xls", "xlsx", "csv", "numbers"].includes(ext))
    return { Icon: FileSpreadsheet, tint: "text-emerald-600" };
  if (
    m.includes("zip") ||
    m.includes("compressed") ||
    m.includes("tar") ||
    ["zip", "rar", "7z", "gz", "tar"].includes(ext)
  )
    return { Icon: FileArchive, tint: "text-amber-500" };
  if (m.includes("word") || m.includes("document") || ["doc", "docx", "pages", "rtf"].includes(ext))
    return { Icon: FileText, tint: "text-blue-600" };
  return { Icon: File, tint: "text-foreground/45" };
}

/** Attachment strip rendered under an email body. Skips inline (cid) parts —
 *  those are embedded in the body already — and shows only real files. */
function MessageAttachments({
  attachments,
  onDownload,
}: {
  attachments: Attachment[];
  onDownload: (att: Attachment) => void;
}) {
  const files = attachments.filter((a) => !a.isInline);
  if (files.length === 0) return null;
  return (
    <div className="comp-email-message-viewer__inline-attachments mt-3 pt-3 border-t-[0.5px] border-border/50">
      <div className="comp-email-message-viewer__inline-attachments-head flex items-center gap-1.5 mb-2 text-foreground/45">
        <Paperclip size={12} />
        <span className="font-medium">
          {files.length} attachment{files.length !== 1 ? "s" : ""}
        </span>
      </div>
      <div className="comp-email-message-viewer__inline-attachments-grid flex flex-wrap gap-2">
        {files.map((att) => {
          const { Icon, tint } = attachmentVisual(att.mimeType, att.filename);
          return (
            <button
              key={att.id}
              {...ctxAttrs({
                type: "email.attachment",
                id: String(att.id),
                label: att.filename || "attachment",
                source: String(att.messageId),
              })}
              onClick={() => onDownload(att)}
              className="comp-email-message-viewer__inline-attachment group flex items-center gap-2.5 w-[220px] max-w-full pl-2.5 pr-3 py-2 rounded-lg border border-border/50 bg-foreground/[0.02] hover:bg-foreground/[0.05] text-left"
              title={`Download ${att.filename || "attachment"}`}
            >
              <span
                className={`comp-email-message-viewer__inline-attachment-icon shrink-0 flex items-center justify-center w-9 h-9 rounded-md bg-foreground/[0.06] ${tint}`}
              >
                <Icon size={18} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="comp-email-message-viewer__inline-attachment-name block truncate font-medium text-foreground/90">
                  {att.filename || "attachment"}
                </span>
                <span className="comp-email-message-viewer__inline-attachment-meta block text-foreground/45 tabular-nums">
                  {formatFileSize(att.size)}
                </span>
              </span>
              <Download
                size={13}
                className="shrink-0 text-foreground/40 group-hover:text-foreground/70"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Envelope-time attachment metadata. These controls intentionally fetch only
 * the clicked IMAP part; merely viewing the message keeps the bytes remote. */
function MessageAttachmentParts({
  parts,
  downloadingPartSpec,
  onDownload,
  onSetOfflinePin,
}: {
  parts: AttachmentPart[];
  downloadingPartSpec: string | null;
  onDownload: (part: AttachmentPart) => void;
  onSetOfflinePin: (pinned: boolean) => void;
}) {
  const files = parts.filter((part) => !part.isInline);
  const downloadedFiles = files.filter((part) => part.downloaded);
  const allDownloadedFilesPinned = downloadedFiles.length > 0 && downloadedFiles.every((part) => part.offlinePinned);
  if (files.length === 0) return null;
  return (
    <div className="comp-email-message-viewer__inline-attachments mt-3 pt-3 border-t-[0.5px] border-border/50">
      <div className="comp-email-message-viewer__inline-attachments-head flex items-center gap-1.5 mb-2 text-foreground/45">
        <Paperclip size={12} />
        <span className="font-medium">
          {files.length} attachment{files.length !== 1 ? "s" : ""}
        </span>
        {downloadedFiles.length > 0 && (
          <button
            type="button"
            onClick={() => onSetOfflinePin(!allDownloadedFilesPinned)}
            className="comp-email-message-viewer__offline-pin ml-auto inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-border/50 text-foreground/70 hover:bg-foreground/[0.05]"
            title={allDownloadedFilesPinned ? "Allow cached attachments to be removed when space is needed" : "Keep downloaded attachments available offline"}
          >
            {allDownloadedFilesPinned ? <PinOff size={12} /> : <Pin size={12} />}
            <span>{allDownloadedFilesPinned ? "Offline" : "Keep offline"}</span>
          </button>
        )}
      </div>
      <div className="comp-email-message-viewer__inline-attachments-grid flex flex-wrap gap-2">
        {files.map((part) => {
          const { Icon, tint } = attachmentVisual(part.mimeType, part.filename);
          const downloading = downloadingPartSpec === part.partSpec;
          return (
            <button
              key={part.partSpec}
              {...ctxAttrs({
                type: "email.attachment",
                id: part.partSpec,
                label: part.filename || "attachment",
              })}
              onClick={() => onDownload(part)}
              disabled={downloading}
              className="comp-email-message-viewer__inline-attachment group flex items-center gap-2.5 w-[220px] max-w-full pl-2.5 pr-3 py-2 rounded-lg border border-border/50 bg-foreground/[0.02] hover:bg-foreground/[0.05] disabled:opacity-60 text-left"
              title={`${part.downloaded ? "Save" : "Download"} ${part.filename || "attachment"}`}
            >
              <span
                className={`comp-email-message-viewer__inline-attachment-icon shrink-0 flex items-center justify-center w-9 h-9 rounded-md bg-foreground/[0.06] ${tint}`}
              >
                <Icon size={18} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="comp-email-message-viewer__inline-attachment-name block truncate font-medium text-foreground/90">
                  {part.filename || "attachment"}
                </span>
                <span className="comp-email-message-viewer__inline-attachment-meta block text-foreground/45 tabular-nums">
                  {formatFileSize(part.size)} · {part.downloaded ? "Downloaded" : "Available"}
                </span>
              </span>
              {downloading ? (
                <LoadingSpinner label="Downloading attachment" />
              ) : (
                <Download
                  size={13}
                  className="shrink-0 text-foreground/40 group-hover:text-foreground/70"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Component ──────────────────────────────────────────────────────

export default function EmailMessageViewer({ onBack }: { onBack?: () => void } = {}) {
  const openCompose = useOpenCompose();
  const isLight = useAtomValue(isLightModeAtom);
  const selectedMessageId = useAtomValue(selectedMessageIdAtom);
  const setSelectedMessageId = useSetAtom(selectedMessageIdAtom);
  const selectedMailboxId = useAtomValue(selectedMailboxIdAtom);
  const selectedAccountId = useAtomValue(selectedAccountIdAtom);
  const selectedThreadId = useAtomValue(selectedThreadIdAtom);
  const setProjectEmailThreads = useSetAtom(projectEmailThreadsAtom);
  const projectEmailThreads = useAtomValue(projectEmailThreadsAtom);
  const setFooterStatus = useSetAtom(emailFooterStatusAtom);
  const listFilter = useAtomValue(emailListFilterAtom);
  const [viewMode, setViewMode] = useAtom(emailViewModeAtom);
  const [contentTab, setContentTab] = useAtom(emailContentTabAtom);
  // Browse | Agent | Settings — mirrors the Overview page's tabbed shell.
  const [viewerTab, setViewerTab] = useState<"browse" | "agent" | "settings">("browse");
  const [peopleFilter, setPeopleFilter] = useAtom(emailPeopleFilterAtom);
  const getMessage = useEmailStore((s) => s.getMessage);
  const getMessageBody = useEmailStore((s) => s.getMessageBody);
  const getAttachments = useEmailStore((s) => s.getAttachments);
  const listAttachmentParts = useEmailStore((s) => s.listAttachmentParts);
  const fetchBody = useEmailStore((s) => s.fetchBody);
  const fetchAttachment = useEmailStore((s) => s.fetchAttachment);
  const setOfflineCachePin = useEmailStore((s) => s.setOfflineCachePin);
  const setFlags = useEmailStore((s) => s.setFlags);
  const deleteMessages = useEmailStore((s) => s.deleteMessages);
  const saveAttachmentToDisk = useEmailStore((s) => s.saveAttachmentToDisk);
  const confirm = useConfirm();
  // Delete is opt-in via Settings → Messages → Deleting. Read live so the
  // toolbar delete button hides/shows with the setting.
  const deleteEnabled = uiStore.get("app_prefs", "rp:emailEnableDelete") === "1";
  const loadTags = useEmailStore((s) => s.loadTags);
  const createTag = useEmailStore((s) => s.createTag);
  const tagMessages = useEmailStore((s) => s.tagMessages);
  const untagMessages = useEmailStore((s) => s.untagMessages);
  const tagsForMessages = useEmailStore((s) => s.tagsForMessages);
  const [message, setMessage] = useState<Message | null>(null);
  const [body, setBody] = useState<MessageBody | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attachmentParts, setAttachmentParts] = useState<AttachmentPart[]>([]);
  const [downloadingPartSpec, setDownloadingPartSpec] = useState<string | null>(null);
  const [loadingHeader, setLoadingHeader] = useState(false);
  const [loadingBody, setLoadingBody] = useState(false);
  // Tags + smart category for the active message.
  const [accountTags, setAccountTags] = useState<Tag[]>([]);
  const [msgTags, setMsgTags] = useState<Tag[]>([]);
  const [newTagName, setNewTagName] = useState("");
  // Local override of the active message's category so the badge updates
  // immediately after a manual set (the message object is cached).
  const [categoryOverride, setCategoryOverride] = useState<string | null>(null);

  // ── Thread conversation state ───────────────────────────────────
  const [threadMessages, setThreadMessages] = useState<Message[]>([]);
  const [threadBodies, setThreadBodies] = useState<Record<number, MessageBody | null>>({});
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [loadingThread, setLoadingThread] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const threadScrollRef = useRef<HTMLDivElement>(null);

  // Per-body light/dark toggle — defaults to app theme, persisted in uiStore
  const [bodyDark, setBodyDark] = useState(() => {
    const stored = uiStore.get("app_prefs", "rp:emailBodyDark");
    if (stored !== null) return stored === "1";
    return !isLight; // default to app theme on first use
  });

  const isThreadView = selectedThreadId != null;
  const threads = useEmailStore((s) => selectedMailboxId ? s.threads[selectedMailboxId] : undefined);
  // Project-email views span mailboxes and set no global mailbox, so fall back
  // to the project atom to resolve the active thread.
  const selectedThread =
    threads?.find((t) => t.id === selectedThreadId) ??
    projectEmailThreads.find((t) => t.id === selectedThreadId);
  // Effective mailbox for read/flag ops: the global selection when present,
  // otherwise the selected thread's own mailbox (project-email mode).
  const effectiveMailboxId = selectedMailboxId ?? selectedThread?.mailboxId ?? null;
  const selectedThreadMsgCount = selectedThread?.msgCount ?? 0;

  // Ref to break React Compiler dep cycle: loadThreadBody changes when
  // threadBodies changes, which would re-trigger the loading effect.
  // Initialized as null — assigned after useCallback below.
  const loadThreadBodyRef = useRef<((msgId: number) => Promise<void>) | null>(null);

  const THREAD_PAGE_SIZE = 50;

  // ── Load thread messages ────────────────────────────────────────
  useEffect(() => {
    if (!isThreadView) {
      setThreadMessages([]);
      setThreadBodies({});
      setCollapsed(new Set());
      setHasMoreMessages(false);
      setPeopleFilter(new Set<string>());
      return;
    }
    setPeopleFilter(new Set<string>());
    setThreadBodies({});

    let cancelled = false;
    setLoadingThread(true);
    setHasMoreMessages(false);
    setFooterStatus("Loading conversation…");

    // Backend ignores mailboxId when threadId is provided, so 0 is safe
    const loadPromise = callEmail<Message[]>("listMessages", {
      mailboxId: selectedMailboxId ?? 0,
      threadId: selectedThreadId,
      limit: THREAD_PAGE_SIZE,
      offset: 0,
    });

    loadPromise
      .then((msgs) => {
        if (cancelled) return;
        // Reverse so newest message is first (top of list)
        const reversed = [...msgs].reverse();
        setThreadMessages(reversed);
        setHasMoreMessages(msgs.length === THREAD_PAGE_SIZE);
        // Collapse all except the first (most recent)
        const toCollapse = new Set(reversed.slice(1).map((m) => m.id));
        setCollapsed(toCollapse);
        // Auto-load body for the first (expanded) message
        if (reversed.length > 0) {
          loadThreadBodyRef.current?.(reversed[0].id);
        }

        // Mark all unseen messages in the thread as read
        const unseenIds = reversed.filter((m) => !m.isSeen).map((m) => m.id);
        if (unseenIds.length > 0 && effectiveMailboxId) {
          setFlags(unseenIds, effectiveMailboxId, { isSeen: true }).catch(() => {});
          // Optimistically mark all as seen in local state
          setThreadMessages((prev) =>
            prev.map((m) => unseenIds.includes(m.id) ? { ...m, isSeen: true } : m)
          );
          // Update thread hasUnread + mailbox unseen count
          useEmailStore.setState((s) => {
            const updatedThreads = effectiveMailboxId && s.threads[effectiveMailboxId]
              ? {
                  ...s.threads,
                  [effectiveMailboxId]: s.threads[effectiveMailboxId].map((t) =>
                    t.id === selectedThreadId ? { ...t, hasUnread: false } : t
                  ),
                }
              : s.threads;
            // Decrement mailbox unseen count
            const acctId = reversed[0]?.accountId;
            const mboxes = acctId != null ? s.mailboxes[acctId] : undefined;
            const updatedMailboxes = mboxes
              ? {
                  ...s.mailboxes,
                  [acctId]: mboxes.map((mb) =>
                    mb.id === effectiveMailboxId
                      ? { ...mb, unseenCount: Math.max(0, mb.unseenCount - unseenIds.length) }
                      : mb
                  ),
                }
              : s.mailboxes;
            return { threads: updatedThreads, mailboxes: updatedMailboxes };
          });
          // Update project email threads atom (used by project email views)
          setProjectEmailThreads((prev) =>
            prev.map((t) => t.id === selectedThreadId ? { ...t, hasUnread: false } : t)
          );
        }
      })
      .catch(() => {
        if (!cancelled) setThreadMessages([]);
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingThread(false);
          setFooterStatus(null);
        }
      });

    return () => { cancelled = true; setFooterStatus(null); };
  }, [selectedThreadId, selectedMailboxId, effectiveMailboxId]);

  // Ref to avoid re-creating loadThreadBody when threadBodies changes
  const threadBodiesRef = useRef(threadBodies);
  threadBodiesRef.current = threadBodies;

  // Load body for a specific thread message + mark as read
  const loadThreadBody = useCallback(
    async (msgId: number) => {
      if (threadBodiesRef.current[msgId] !== undefined) return;
      // Set placeholder to prevent duplicate loads
      setThreadBodies((prev) => ({ ...prev, [msgId]: null }));
      try {
        // If body isn't fetched yet, try to fetch it from IMAP
        const msg = await getMessage(msgId);
        if (msg && !msg.bodyFetched) {
          // Backend resolves the correct mailbox when uid=0
          await fetchBodyWithRetry(fetchBody, msgId, effectiveMailboxId ?? 0, 0).catch((err) => {
            console.warn("[email] Thread body fetch failed for message", msgId, err);
          });
          // Re-read message to get the updated snippet from body extraction
          const updated = await getMessage(msgId);
          if (updated?.snippet && updated.threadId && effectiveMailboxId) {
            // Propagate snippet to thread list so list row shows excerpt
            useEmailStore.setState((s) => {
              const list = s.threads[effectiveMailboxId];
              if (!list) return s;
              return {
                threads: {
                  ...s.threads,
                  [effectiveMailboxId]: list.map((t) =>
                    t.id === updated.threadId
                      ? { ...t, snippet: updated.snippet, snippetStale: false }
                      : t
                  ),
                },
              };
            });
          }
        }
        const body = await getMessageBody(msgId);
        setThreadBodies((prev) => ({ ...prev, [msgId]: body ?? EMPTY_BODY }));

        // Auto-mark as read when message is opened
        if (msg && !msg.isSeen && effectiveMailboxId) {
          // Optimistically update the thread message list
          setThreadMessages((prev) =>
            prev.map((m) => m.id === msgId ? { ...m, isSeen: true } : m)
          );
          // Persist to server
          setFlags([msgId], effectiveMailboxId, { isSeen: true }).catch(() => {});
          // Update thread list + mailbox unseen count
          useEmailStore.setState((s) => {
            const acctId = msg.accountId;
            const mboxes = s.mailboxes[acctId];
            const newMailboxes = mboxes
              ? { ...s.mailboxes, [acctId]: mboxes.map((mb) => mb.id === effectiveMailboxId ? { ...mb, unseenCount: Math.max(0, mb.unseenCount - 1) } : mb) }
              : s.mailboxes;
            return { mailboxes: newMailboxes };
          });
          // Reflect read-state in the project-email list (no global mailbox there).
          if (msg.threadId != null) {
            setProjectEmailThreads((prev) =>
              prev.map((t) => t.id === msg.threadId ? { ...t, hasUnread: false } : t)
            );
          }
        }
      } catch (err) {
        console.warn("[email] Thread body load failed for message", msgId, err);
        // Body fetch failed — show empty body instead of infinite spinner
        setThreadBodies((prev) => ({ ...prev, [msgId]: EMPTY_BODY }));
      }
    },
    [getMessage, getMessageBody, fetchBody, effectiveMailboxId, setFlags, setProjectEmailThreads]
  );
  loadThreadBodyRef.current = loadThreadBody;

  // Ref so toggleCollapse can read collapsed state without re-creating on every change
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;

  const toggleCollapse = useCallback(
    (msgId: number) => {
      const wasCollapsed = collapsedRef.current.has(msgId);
      setCollapsed((prev) => {
        const next = new Set(prev);
        if (next.has(msgId)) {
          next.delete(msgId);
        } else {
          next.add(msgId);
        }
        return next;
      });
      // Load body outside state updater — side effects in updaters violate
      // React's purity rules and break under the React Compiler.
      if (wasCollapsed) {
        loadThreadBody(msgId);
      }
    },
    [loadThreadBody]
  );

  // ── Load more thread messages on scroll ─────────────────────────
  const handleThreadScroll = useCallback(() => {
    const el = threadScrollRef.current;
    if (!el || !hasMoreMessages || loadingMoreRef.current || !selectedThreadId) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 400) {
      loadingMoreRef.current = true;
      setLoadingMore(true);
      callEmail<Message[]>("listMessages", {
        mailboxId: selectedMailboxId ?? 0,
        threadId: selectedThreadId,
        limit: THREAD_PAGE_SIZE,
        offset: threadMessages.length,
      })
        .then((msgs) => {
          if (msgs.length < THREAD_PAGE_SIZE) setHasMoreMessages(false);
          if (msgs.length > 0) {
            // Backend returns oldest-first; reverse so newest is first, then append (older messages go to bottom)
            const reversed = [...msgs].reverse();
            setThreadMessages((prev) => [...prev, ...reversed]);
            // Collapse newly loaded messages
            setCollapsed((prev) => {
              const next = new Set(prev);
              for (const m of reversed) next.add(m.id);
              return next;
            });
          }
        })
        .catch(() => {})
        .finally(() => { loadingMoreRef.current = false; setLoadingMore(false); });
    }
  }, [hasMoreMessages, selectedMailboxId, selectedThreadId, threadMessages.length]);

  // Load single message when selection changes (non-thread mode)
  useEffect(() => {
    if (isThreadView) return; // Thread view handles its own loading

    if (!selectedMessageId) {
      setMessage(null);
      setBody(null);
      setAttachments([]);
      return;
    }

    let cancelled = false;
    setLoadingHeader(true);
    setLoadingBody(true);
    setBody(null);
    setAttachments([]);

    (async () => {
      // Phase 1: Load header (fast -- local DB read)
      try {
        const msg = await getMessage(selectedMessageId);
        if (cancelled || !msg) { setLoadingHeader(false); setLoadingBody(false); return; }
        setMessage(msg);
        setLoadingHeader(false);

        // Auto-mark as read + optimistic update
        if (!msg.isSeen && selectedMailboxId) {
          setMessage((prev) => prev ? { ...prev, isSeen: true } : prev);
          useEmailStore.setState((s) => {
            const list = s.messages[selectedMailboxId];
            const newMessages = list
              ? { ...s.messages, [selectedMailboxId]: list.map((m) => m.id === selectedMessageId ? { ...m, isSeen: true } : m) }
              : s.messages;
            // Decrement unseen count on the mailbox
            const acctId = msg.accountId;
            const mboxes = s.mailboxes[acctId];
            const newMailboxes = mboxes
              ? { ...s.mailboxes, [acctId]: mboxes.map((mb) => mb.id === selectedMailboxId ? { ...mb, unseenCount: Math.max(0, mb.unseenCount - 1) } : mb) }
              : s.mailboxes;
            // Update thread hasUnread if this message belongs to a thread
            const tid = msg.threadId;
            const threadList = s.threads[selectedMailboxId];
            const updatedThreads = tid && threadList
              ? { ...s.threads, [selectedMailboxId]: threadList.map((t) => t.id === tid ? { ...t, hasUnread: false } : t) }
              : s.threads;
            return { messages: newMessages, mailboxes: newMailboxes, threads: updatedThreads };
          });
          setFlags([msg.id], selectedMailboxId, { isSeen: true }).catch(() => {});
          // Update project email threads atom
          if (msg.threadId) {
            const tid = msg.threadId;
            setProjectEmailThreads((prev) =>
              prev.map((t) => t.id === tid ? { ...t, hasUnread: false } : t)
            );
          }
        }

        // MIME-part metadata is independent of body retrieval, so start its
        // local query immediately instead of waiting on the selected-body IMAP
        // round trip. It contains no attachment bytes.
        const attachmentPartsPromise = listAttachmentParts(selectedMessageId);

        // Phase 2: Load body (may be slow -- IMAP fetch if not cached)
        // Retries up to 3 times with backoff if pool is exhausted
        if (!msg.bodyFetched) {
          try {
            await fetchBodyWithRetry(fetchBody, selectedMessageId, selectedMailboxId ?? 0, 0);
          } catch (err) {
            console.warn("[email] Body fetch failed after retries:", err);
          }
        }

        const [msgBody, atts, parts] = await Promise.all([
          getMessageBody(selectedMessageId),
          getAttachments(selectedMessageId),
          attachmentPartsPromise,
        ]);
        if (!cancelled) {
          setBody(msgBody);
          setAttachments(atts);
          setAttachmentParts(parts);
        }
      } catch (err) {
        console.error("[email] Message load failed:", err);
      }
      if (!cancelled) setLoadingBody(false);
    })();

    return () => { cancelled = true; };
  }, [selectedMessageId, isThreadView]);

  // Build srcdoc for iframe (replaces doc.write approach that fails in Tauri sandbox)
  const isDark = !isLight && bodyDark;
  const srcdoc = useEmailSrcdoc(body, isDark, false, String(message?.id ?? selectedMessageId ?? ""));

  // Active message: single-message mode uses `message`, thread mode uses the latest thread message
  const activeMsg = message ?? threadMessages[0] ?? null;

  async function handleReply() {
    if (!activeMsg || !selectedAccountId) return;
    await openCompose({
      accountId: selectedAccountId,
      mode: "reply",
      replyToId: activeMsg.id,
    });
  }

  async function handleReplyAll() {
    if (!activeMsg || !selectedAccountId) return;
    await openCompose({
      accountId: selectedAccountId,
      mode: "replyAll",
      replyToId: activeMsg.id,
    });
  }

  async function handleForward() {
    if (!activeMsg || !selectedAccountId) return;
    await openCompose({
      accountId: selectedAccountId,
      mode: "forward",
      replyToId: activeMsg.id,
    });
  }

  async function handleArchive() {
    if (!activeMsg || !selectedMailboxId || !selectedAccountId) return;
    const mailboxes = useEmailStore.getState().mailboxes[selectedAccountId];
    if (!mailboxes) return;
    // A real Archive folder if present, else Gmail's All Mail (the backend
    // handles Gmail's label-based archive). Skip if already in the target.
    const target =
      mailboxes.find((mb) => mb.role === "archive") ??
      mailboxes.find((mb) => mb.role === "all");
    if (!target || target.id === selectedMailboxId) return;
    await useEmailStore.getState().archiveMessages([activeMsg.id], selectedMailboxId);
  }

  async function handleDelete() {
    if (!activeMsg || !selectedMailboxId) return;
    const ok = await confirm({
      title: "Delete email?",
      description: "This permanently deletes this message. This cannot be undone.",
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (ok) await deleteMessages([activeMsg.id], selectedMailboxId);
  }

  // Move the active message to a chosen mailbox (folder).
  async function handleMoveTo(toMailboxId: number) {
    if (!activeMsg || !selectedMailboxId || toMailboxId === selectedMailboxId) return;
    await useEmailStore.getState().moveMessages([activeMsg.id], selectedMailboxId, toMailboxId);
  }

  // Sticky manual category override (person | notification | newsletter).
  async function handleSetCategory(category: "person" | "notification" | "newsletter") {
    if (!activeMsg) return;
    await callEmail("setCategory", { input: { messageIds: [activeMsg.id], category } });
    setCategoryOverride(category);
  }

  async function handleToggleTag(tag: Tag, on: boolean) {
    if (!activeMsg) return;
    if (on) {
      await tagMessages([activeMsg.id], tag.id);
      setMsgTags((prev) => (prev.some((t) => t.id === tag.id) ? prev : [...prev, tag]));
    } else {
      await untagMessages([activeMsg.id], tag.id);
      setMsgTags((prev) => prev.filter((t) => t.id !== tag.id));
    }
  }

  async function handleCreateAndApplyTag() {
    const name = newTagName.trim();
    if (!name || !activeMsg || !selectedAccountId) return;
    const tag = await createTag(selectedAccountId, name);
    setNewTagName("");
    setAccountTags((prev) => (prev.some((t) => t.id === tag.id) ? prev : [...prev, tag]));
    await handleToggleTag(tag, true);
  }

  // Load the account's tags + the active message's tags, and clear any local
  // category override, whenever the active message changes.
  const activeMsgId = activeMsg?.id ?? null;
  useEffect(() => {
    setCategoryOverride(null);
    if (activeMsgId == null) {
      setMsgTags([]);
      return;
    }
    let cancelled = false;
    if (selectedAccountId) {
      loadTags(selectedAccountId)
        .then((tags) => { if (!cancelled) setAccountTags(tags); })
        .catch(() => {});
    }
    tagsForMessages([activeMsgId])
      .then((map) => { if (!cancelled) setMsgTags(map[activeMsgId] ?? []); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [activeMsgId, selectedAccountId, loadTags, tagsForMessages]);

  // Mailboxes for the Move-to menu (exclude the current mailbox).
  const moveTargets = (selectedAccountId
    ? useEmailStore.getState().mailboxes[selectedAccountId] ?? []
    : []
  ).filter((mb) => mb.id !== selectedMailboxId);

  const activeCategory = categoryOverride ?? (activeMsg as { category?: string | null } | null)?.category ?? null;
  const CATEGORY_LABELS: Record<string, string> = {
    person: "People",
    notification: "Notifications",
    newsletter: "Newsletters",
  };

  async function handleDownloadAttachment(att: Attachment) {
    try {
      await saveAttachmentToDisk(att.id, att.filename || "attachment");
    } catch (err) {
      console.error("[email] Failed to save attachment:", err);
    }
  }

  async function handleDownloadAttachmentPart(part: AttachmentPart) {
    if (!selectedMessageId) return;
    const destPath = part.filename || "attachment";

    const cached = part.attachmentId == null
      ? null
      : attachments.find((attachment) => attachment.id === part.attachmentId) ?? null;
    setDownloadingPartSpec(part.partSpec);
    try {
      const attachment = cached ?? await fetchAttachment(
        selectedMessageId,
        part.partSpec,
        selectedMailboxId ?? 0,
        0,
      );
      if (!cached) {
        setAttachments((current) =>
          current.some((currentAttachment) => currentAttachment.id === attachment.id)
            ? current
            : [...current, attachment],
        );
        setAttachmentParts((current) => current.map((currentPart) =>
          currentPart.partSpec === part.partSpec
            ? { ...currentPart, downloaded: true, attachmentId: attachment.id, offlinePinned: false }
            : currentPart,
        ));
      }
      await saveAttachmentToDisk(attachment.id, destPath);
    } catch (err) {
      console.error("[email] Failed to download attachment:", err);
    } finally {
      setDownloadingPartSpec(null);
    }
  }

  async function handleSetOfflineCachePin(pinned: boolean) {
    if (!selectedMessageId) return;
    try {
      await setOfflineCachePin(selectedMessageId, pinned);
      setAttachmentParts((current) => current.map((part) =>
        part.downloaded ? { ...part, offlinePinned: pinned } : part,
      ));
    } catch (err) {
      console.error("[email] Failed to update offline cache preference:", err);
    }
  }

  function handleToggleBodyDark() {
    setBodyDark((prev) => {
      const next = !prev;
      uiStore.set("app_prefs", "rp:emailBodyDark", next ? "1" : "0");
      return next;
    });
  }

  // ── Keyboard shortcuts ───────────────────────────────────────────
  const viewerHandlers = {
    reply: () => { handleReply(); },
    replyAll: () => { handleReplyAll(); },
    forward: () => { handleForward(); },
    archive: () => { handleArchive(); },
    delete: () => { handleDelete(); },
    toggleStar: () => {
      if (!activeMsg || !selectedMailboxId) return;
      setFlags([activeMsg.id], selectedMailboxId, { isFlagged: true }).catch(() => {});
    },
    markRead: () => {
      if (!activeMsg || !selectedMailboxId) return;
      setFlags([activeMsg.id], selectedMailboxId, { isSeen: true }).catch(() => {});
    },
    markUnread: () => {
      if (!activeMsg || !selectedMailboxId) return;
      setFlags([activeMsg.id], selectedMailboxId, { isSeen: false }).catch(() => {});
    },
    backToList: () => setSelectedMessageId(null),
  };
  useEmailShortcuts("viewer", viewerHandlers, !!activeMsg);

  // ── Thread participants (for people filter) ────────────────────
  const { mainParticipants, ccParticipants } = useMemo(() => {
    const mainMap = new Map<string, string>(); // from/to: email -> display name
    const ccMap = new Map<string, string>();   // cc/bcc: email -> display name
    for (const msg of threadMessages) {
      if (msg.fromAddress) {
        const key = msg.fromAddress.toLowerCase();
        if (!mainMap.has(key)) mainMap.set(key, senderName(msg.fromName, msg.fromAddress));
      }
      for (const addr of parseAddressArray(msg.toAddresses)) {
        const key = addr.toLowerCase();
        if (!mainMap.has(key)) mainMap.set(key, addr);
      }
      for (const addr of parseAddressArray(msg.ccAddresses)) {
        const key = addr.toLowerCase();
        if (!mainMap.has(key) && !ccMap.has(key)) ccMap.set(key, addr);
      }
      for (const addr of parseAddressArray(msg.bccAddresses)) {
        const key = addr.toLowerCase();
        if (!mainMap.has(key) && !ccMap.has(key)) ccMap.set(key, addr);
      }
    }
    return {
      mainParticipants: [...mainMap.entries()].map(([email, name]) => ({ email, name })),
      ccParticipants: [...ccMap.entries()].map(([email, name]) => ({ email, name })),
    };
  }, [threadMessages]);
  const allParticipantCount = mainParticipants.length + ccParticipants.length;

  // ── Thread conversation view ────────────────────────────────────
  const visibleThreadMessages = useMemo(() => {
    let msgs = threadMessages;
    if (peopleFilter.size > 0) {
      msgs = msgs.filter((m) => {
        const from = m.fromAddress?.toLowerCase();
        if (from && peopleFilter.has(from)) return true;
        for (const a of parseAddressArray(m.toAddresses)) {
          if (peopleFilter.has(a.toLowerCase())) return true;
        }
        for (const a of parseAddressArray(m.ccAddresses)) {
          if (peopleFilter.has(a.toLowerCase())) return true;
        }
        return false;
      });
    }
    return msgs;
  }, [threadMessages, listFilter, peopleFilter]);

  // Subject bar with Browse | Agent | Settings tabs — shared so it stays
  // visible across thread, loading, empty, and no-selection states.
  const renderSubjectBar = (subject: string) => (
    <div className="comp-email-message-viewer__thread-subject-bar shrink-0 px-2.5 h-8 border-b-[0.5px] border-border flex items-center gap-2">
      <h2 className="comp-email-message-viewer__thread-subject font-medium text-sm tracking-tight truncate flex-1">
        {subject}
      </h2>
      {selectedThreadMsgCount > 1 && (
        <span className="comp-email-message-viewer__thread-count shrink-0 flex items-center gap-1 text-xs text-muted-foreground">
          <MessageSquare size={12} />
          {selectedThreadMsgCount}
        </span>
      )}
      {SHOW_VIEW_TABS && (
        <div className="comp-email-message-viewer__view-tabs shrink-0 flex items-center">
          <SegmentedToggle
            size="sm"
            value={viewerTab}
            onChange={(v) => setViewerTab(v as "browse" | "agent" | "settings")}
            options={[
              { value: "browse", label: <span className="comp-email-message-viewer__view-tab">Browse</span> },
              { value: "agent", label: <span className="comp-email-message-viewer__view-tab">Agent</span> },
              { value: "settings", label: <span className="comp-email-message-viewer__view-tab">Settings</span> },
            ]}
          />
        </div>
      )}
    </div>
  );

  // Agent / Settings tab bodies — identical across viewer states.
  const renderTabBody = () => null;

  if (isThreadView) {
    // Thread subject from first message (absent while loading / empty)
    const threadSubject = visibleThreadMessages[0]
      ? decodeMimeHeader(visibleThreadMessages[0].subject)
      : "";
    const threadAttachmentCount = visibleThreadMessages.filter((m) => m.hasAttachments).length;

    return (
      <div className="comp-email-message-viewer comp-email-message-viewer--thread flex flex-col h-full bg-background">
        {/* Thread subject header — always shown, even when nothing is selected */}
        {renderSubjectBar(threadSubject || "(no subject)")}

        {viewerTab !== "browse" ? (
          renderTabBody()
        ) : loadingThread ? (
          <div className="comp-email-message-viewer__thread-loading flex-1" />
        ) : visibleThreadMessages.length === 0 ? (
          <div className="comp-email-message-viewer__thread-empty flex-1 flex items-center justify-center">
            <p className="opacity-30">No messages in this conversation</p>
          </div>
        ) : (
          <>
        {/* Toolbar */}
        <div className="comp-email-message-viewer__toolbar shrink-0 flex items-center gap-1 px-2.5 h-8 border-b-[0.5px] border-border text-foreground/70">
          {onBack && (
            <button
              onClick={onBack}
              className="comp-email-message-viewer__back-btn flex items-center gap-1 px-2 py-1 rounded-md hover:bg-foreground/5 hover:text-foreground"
            >
              <ArrowLeft size={12} />
              <span>Back</span>
            </button>
          )}
          <button
            onClick={() => { handleReply(); }}
            className="comp-email-message-viewer__toolbar-btn flex items-center gap-1 px-2 py-1 rounded-md hover:bg-foreground/5 hover:text-foreground"
          >
            <Reply size={16} />
            <span>Reply</span>
          </button>
          <button
            onClick={() => { handleReplyAll(); }}
            className="comp-email-message-viewer__toolbar-btn flex items-center gap-1 px-2 py-1 rounded-md hover:bg-foreground/5 hover:text-foreground"
          >
            <ReplyAll size={16} />
            <span>Reply All</span>
          </button>
          <button
            onClick={() => { handleForward(); }}
            className="comp-email-message-viewer__toolbar-btn flex items-center gap-1 px-2 py-1 rounded-md hover:bg-foreground/5 hover:text-foreground"
          >
            <Forward size={16} />
            <span>Forward</span>
          </button>
          <div className="flex-1" />
          {/* Content tab dropdown */}
          <ContentTabDropdown
            value={contentTab}
            onChange={setContentTab}
            attachmentCount={threadAttachmentCount}
          />
          {/* View mode toggle */}
          <div className="comp-email-message-viewer__view-toggle flex items-center border border-border/50 rounded-md overflow-hidden">
            <button
              onClick={() => setViewMode("list")}
              className={`comp-email-message-viewer__view-toggle-btn flex items-center justify-center w-6 h-5 ${
                viewMode === "list" ? "bg-foreground/10 text-foreground" : "text-foreground/40 hover:text-foreground/60"
              }`}
              title="List view"
            >
              <List size={12} />
            </button>
            <button
              onClick={() => setViewMode("calendar")}
              className={`comp-email-message-viewer__view-toggle-btn flex items-center justify-center w-6 h-5 ${
                viewMode === "calendar" ? "bg-foreground/10 text-foreground" : "text-foreground/40 hover:text-foreground/60"
              }`}
              title="Calendar view"
            >
              <CalendarDays size={12} />
            </button>
          </div>
          {/* People filter */}
          {allParticipantCount > 1 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className={`comp-email-message-viewer__people-filter-btn flex items-center justify-center w-6 h-6 rounded-md hover:bg-foreground/5 ${
                    peopleFilter.size > 0 ? "text-primary" : "hover:text-foreground"
                  }`}
                  title="Filter by person"
                >
                  <Users size={13} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="comp-email-message-viewer__people-filter min-w-[180px] max-w-[260px] max-h-[320px] overflow-y-auto">
                <DropdownMenuCheckboxItem
                  checked={peopleFilter.size === 0}
                  onCheckedChange={() => setPeopleFilter(new Set<string>())}
                  onSelect={(e) => e.preventDefault()}
                  className="comp-email-message-viewer__people-filter-item text-xs font-medium"
                >
                  All Participants
                </DropdownMenuCheckboxItem>
                <DropdownMenuSeparator />
                {mainParticipants.map(({ email, name }) => (
                  <DropdownMenuCheckboxItem
                    key={email}
                    checked={peopleFilter.has(email)}
                    onCheckedChange={() => {
                      setPeopleFilter((prev: Set<string>) => {
                        const next = new Set(prev);
                        if (next.has(email)) next.delete(email); else next.add(email);
                        return next;
                      });
                    }}
                    onSelect={(e) => e.preventDefault()}
                    className="comp-email-message-viewer__people-filter-item text-xs"
                  >
                    <span className="truncate">{name}</span>
                  </DropdownMenuCheckboxItem>
                ))}
                {ccParticipants.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="comp-email-message-viewer__people-filter-label text-[10px] text-foreground/40 font-normal">
                      CC / BCC
                    </DropdownMenuLabel>
                    {ccParticipants.map(({ email, name }) => (
                      <DropdownMenuCheckboxItem
                        key={email}
                        checked={peopleFilter.has(email)}
                        onCheckedChange={() => {
                          setPeopleFilter((prev: Set<string>) => {
                            const next = new Set(prev);
                            if (next.has(email)) next.delete(email); else next.add(email);
                            return next;
                          });
                        }}
                        onSelect={(e) => e.preventDefault()}
                        className="comp-email-message-viewer__people-filter-item text-xs"
                      >
                        <span className="truncate">{name}</span>
                      </DropdownMenuCheckboxItem>
                    ))}
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <button
            onClick={() => { handleArchive(); }}
            className="comp-email-message-viewer__toolbar-btn flex items-center justify-center w-6 h-6 rounded-md hover:bg-foreground/5 hover:text-foreground"
            title="Archive"
          >
            <Archive size={13} />
          </button>
          {!isLight && (
            <button
              onClick={handleToggleBodyDark}
              className="comp-email-message-viewer__toolbar-btn flex items-center justify-center w-6 h-6 rounded-md hover:bg-foreground/5 hover:text-foreground"
              title={bodyDark ? "Light email body" : "Dark email body"}
            >
              {bodyDark ? <Sun size={13} /> : <Moon size={13} />}
            </button>
          )}
          {deleteEnabled && (
            <button
              onClick={() => { handleDelete(); }}
              className="comp-email-message-viewer__toolbar-btn comp-email-message-viewer__delete flex items-center justify-center w-6 h-6 rounded-md text-red-500/80 hover:text-red-500 hover:bg-red-500/10"
              title="Delete"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>

        {/* Thread content — switched by content tab */}
        {contentTab === "body" ? (
          viewMode === "calendar" ? (
            <ThreadCalendarView
              messages={visibleThreadMessages}
              threadBodies={threadBodies}
              onMessageClick={(msgId: number) => {
                setCollapsed((prev) => {
                  const next = new Set(prev);
                  next.delete(msgId);
                  return next;
                });
                loadThreadBody(msgId);
              }}
              isDark={isDark}
            />
          ) : (
            <div ref={threadScrollRef} onScroll={handleThreadScroll} className="comp-email-message-viewer__thread flex flex-col overflow-y-auto flex-1 min-h-0">
              {visibleThreadMessages.map((msg) => (
                <ThreadMessageItem
                  key={msg.id}
                  msg={msg}
                  isCollapsed={collapsed.has(msg.id)}
                  onToggle={() => toggleCollapse(msg.id)}
                  body={threadBodies[msg.id] ?? null}
                  isDark={isDark}
                  onDownload={handleDownloadAttachment}
                />
              ))}
              {loadingMore && (
                <div className="comp-email-message-viewer__loading-more flex items-center justify-center py-4">
                  <LoadingSpinner label="Loading older messages…" />
                </div>
              )}
            </div>
          )
        ) : contentTab === "attachment" ? (
          <div className="comp-email-message-viewer__content-pane flex flex-col flex-1 min-h-0">
            <BackToEmailBar onBack={() => setContentTab("body")} label="Attachments" />
            <ThreadAttachmentsPanel
              messages={visibleThreadMessages}
              onDownload={handleDownloadAttachment}
              threadBodies={threadBodies}
            />
          </div>
        ) : (
          <div className="comp-email-message-viewer__content-pane flex flex-col flex-1 min-h-0">
            <BackToEmailBar onBack={() => setContentTab("body")} label="Code" />
            <ThreadCodePanel
              messages={visibleThreadMessages}
              threadBodies={threadBodies}
            />
          </div>
        )}
          </>
        )}
      </div>
    );
  }

  // ── Single message empty / loading states ─────────────────────────

  if (!selectedMessageId) {
    return (
      <div className="comp-email-message-viewer flex flex-col h-full bg-background">
        {renderSubjectBar("")}
        {viewerTab !== "browse" ? (
          renderTabBody()
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <Mail size={32} className="mx-auto opacity-[0.06] mb-3" />
              <p className="opacity-30">Select a message to read</p>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (loadingHeader || !message) {
    return (
      <div className="comp-email-message-viewer flex flex-col h-full relative bg-background">
        {loadingHeader ? (
          <LoadingSpinner label="Loading message…" />
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <p className="opacity-30">Message not found</p>
          </div>
        )}
      </div>
    );
  }

  const fromDisplay = senderName(message.fromName, message.fromAddress);
  const subject = decodeMimeHeader(message.subject);

  return (
    <div className="comp-email-message-viewer flex flex-col h-full">
      {/* Action bar — fixed at top */}
      <div className="comp-email-message-viewer__actions shrink-0 flex items-center gap-0.5 px-3 h-8 border-b-[0.5px] border-border">
        <button
          onClick={handleReply}
          className="comp-email-message-viewer__btn comp-email-message-viewer__reply flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-foreground/5 text-foreground/70 hover:text-foreground"
          title="Reply"
        >
          <Reply size={16} />
          <span>Reply</span>
        </button>
        <button
          onClick={handleReplyAll}
          className="comp-email-message-viewer__btn comp-email-message-viewer__reply-all flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-foreground/5 text-foreground/70 hover:text-foreground"
          title="Reply All"
        >
          <ReplyAll size={16} />
          <span>Reply All</span>
        </button>
        <button
          onClick={handleForward}
          className="comp-email-message-viewer__btn comp-email-message-viewer__forward flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-foreground/5 text-foreground/70 hover:text-foreground"
          title="Forward"
        >
          <Forward size={16} />
          <span>Forward</span>
        </button>
        <div className="flex-1" />
        {/* Content tab dropdown */}
        <ContentTabDropdown
          value={contentTab}
          onChange={setContentTab}
          attachmentCount={attachments.length}
        />
        {activeMsg && (
          <>
            {/* Move to mailbox */}
            {moveTargets.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className="comp-email-message-viewer__btn comp-email-message-viewer__move flex items-center justify-center w-7 h-7 rounded-md hover:bg-foreground/5 text-foreground/70 hover:text-foreground"
                    title="Move to mailbox"
                  >
                    <FolderInput size={14} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>Move to</DropdownMenuLabel>
                  {moveTargets.map((mb) => (
                    <DropdownMenuItem
                      key={mb.id}
                      onClick={() => handleMoveTo(mb.id).catch(() => {})}
                    >
                      {mb.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {/* Smart category override */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="comp-email-message-viewer__btn comp-email-message-viewer__category flex items-center justify-center w-7 h-7 rounded-md hover:bg-foreground/5 text-foreground/70 hover:text-foreground"
                  title={activeCategory ? `Category: ${CATEGORY_LABELS[activeCategory] ?? activeCategory}` : "Set category"}
                >
                  <Inbox size={14} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Category</DropdownMenuLabel>
                {(["person", "notification", "newsletter"] as const).map((c) => (
                  <DropdownMenuCheckboxItem
                    key={c}
                    checked={activeCategory === c}
                    onCheckedChange={() => handleSetCategory(c).catch(() => {})}
                  >
                    {CATEGORY_LABELS[c]}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            {/* Tags */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="comp-email-message-viewer__btn comp-email-message-viewer__tags flex items-center justify-center w-7 h-7 rounded-md hover:bg-foreground/5 text-foreground/70 hover:text-foreground"
                  title="Tags"
                >
                  <TagIcon size={14} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Tags</DropdownMenuLabel>
                {accountTags.map((t) => (
                  <DropdownMenuCheckboxItem
                    key={t.id}
                    checked={msgTags.some((mt) => mt.id === t.id)}
                    onCheckedChange={(v) => handleToggleTag(t, !!v).catch(() => {})}
                  >
                    {t.name}
                  </DropdownMenuCheckboxItem>
                ))}
                {accountTags.length > 0 && <DropdownMenuSeparator />}
                <div className="px-2 py-1.5">
                  <input
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleCreateAndApplyTag().catch(() => {});
                    }}
                    onClick={(e) => e.stopPropagation()}
                    placeholder="New tag…"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    className="comp-email-message-viewer__new-tag w-full bg-foreground/5 rounded px-2 py-1 outline-none"
                  />
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
        <button
          onClick={handleArchive}
          className="comp-email-message-viewer__btn comp-email-message-viewer__archive flex items-center justify-center w-7 h-7 rounded-md hover:bg-foreground/5 text-foreground/50 hover:text-foreground"
          title="Archive"
        >
          <Archive size={14} />
        </button>
        {!isLight && (
          <button
            onClick={handleToggleBodyDark}
            className="comp-email-message-viewer__btn comp-email-message-viewer__btn--theme flex items-center justify-center w-7 h-7 rounded-md hover:bg-foreground/5 text-foreground/50 hover:text-foreground"
            title={bodyDark ? "Light email body" : "Dark email body"}
          >
            {bodyDark ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        )}
        {deleteEnabled && (
          <button
            onClick={handleDelete}
            className="comp-email-message-viewer__btn comp-email-message-viewer__delete flex items-center justify-center w-7 h-7 rounded-md text-red-500/80 hover:text-red-500 hover:bg-red-500/10"
            title="Delete"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>

      {/* Content switched by tab */}
      {contentTab === "body" ? (
        <div className="comp-email-message-viewer__scroll flex-1 min-h-0 overflow-y-auto">
          {/* Message header */}
          <div className="comp-email-message-viewer__header px-5 py-4 border-b-[0.5px] border-border">
            <h2 className="comp-email-message-viewer__subject font-semibold text-lg tracking-tight mb-3 leading-snug">
              {subject || "(no subject)"}
            </h2>
            {(activeCategory || msgTags.length > 0) && (
              <div className="comp-email-message-viewer__labels flex items-center flex-wrap gap-1.5 mb-3">
                {activeCategory && (
                  <span className="comp-email-message-viewer__category-badge inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-foreground/10 text-foreground/80">
                    {CATEGORY_LABELS[activeCategory] ?? activeCategory}
                  </span>
                )}
                {msgTags.map((t) => (
                  <span
                    key={t.id}
                    className="comp-email-tag-chip inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium"
                    style={
                      t.color
                        ? { backgroundColor: `${t.color}33`, color: t.color }
                        : { backgroundColor: "rgba(127,127,127,0.18)" }
                    }
                  >
                    {t.name}
                  </span>
                ))}
              </div>
            )}
            <div className="comp-email-message-viewer__sender-row flex items-start gap-3">
              <EmailAvatar
                key={message.id}
                email={message.fromAddress}
                name={message.fromName}
                className="comp-email-message-viewer__avatar shrink-0 w-7 h-7 rounded-full flex items-center justify-center mt-0.5 font-semibold text-[10px]"
              />
              <div className="comp-email-message-viewer__sender-info flex-1 min-w-0">
                <div className="comp-email-message-viewer__sender-line flex items-baseline gap-2">
                  <span className="comp-email-message-viewer__sender-name font-medium text-foreground">
                    {fromDisplay}
                  </span>
                  {message.fromName && message.fromAddress && (
                    <span className="comp-email-message-viewer__sender-email text-foreground/40 truncate">
                      &lt;{message.fromAddress}&gt;
                    </span>
                  )}
                </div>
                <div className="comp-email-message-viewer__to mt-0.5 text-foreground/50">
                  To: {parseAddresses(message.toAddresses)}
                </div>
                {message.ccAddresses && (
                  <div className="comp-email-message-viewer__cc text-foreground/50">
                    Cc: {parseAddresses(message.ccAddresses)}
                  </div>
                )}
                <div className="comp-email-message-viewer__date mt-1 text-foreground/35">
                  {formatFullDate(message.date)}
                </div>
              </div>
            </div>
          </div>

          {/* Body — iframe expands to content height, scrolls with parent */}
          <div className="comp-email-message-viewer__body-wrapper relative">
            {loadingBody ? (
              <div className="relative h-20">
                <LoadingSpinner label="Loading email body…" />
              </div>
            ) : hasBodyContent(body) ? (
              <SingleMessageIframe srcdoc={srcdoc} isDark={isDark} />
            ) : (
              <div className="comp-email-message-viewer__body-empty py-6 px-6 text-foreground/70">
                (no content)
              </div>
            )}
          </div>

          {/* Attachments — under the body, Spark-style */}
          {attachmentParts.some((part) => !part.isInline) ? (
            <div className="comp-email-message-viewer__attachments px-5 pb-5">
              <MessageAttachmentParts
                parts={attachmentParts}
                downloadingPartSpec={downloadingPartSpec}
                onDownload={handleDownloadAttachmentPart}
                onSetOfflinePin={handleSetOfflineCachePin}
              />
            </div>
          ) : attachments.some((attachment) => !attachment.isInline) ? (
            <div className="comp-email-message-viewer__attachments px-5 pb-5">
              <MessageAttachments attachments={attachments} onDownload={handleDownloadAttachment} />
            </div>
          ) : null}
        </div>
      ) : contentTab === "attachment" ? (
        <div className="comp-email-message-viewer__content-pane flex flex-col flex-1 min-h-0">
          <BackToEmailBar onBack={() => setContentTab("body")} label="Attachments" />
          <SingleMessageAttachmentsPanel
            attachments={attachments}
            body={body}
            onDownload={handleDownloadAttachment}
            loading={loadingBody}
            resourceId={String(message?.id ?? selectedMessageId ?? "")}
          />
        </div>
      ) : (
        <div className="comp-email-message-viewer__content-pane flex flex-col flex-1 min-h-0">
          <BackToEmailBar onBack={() => setContentTab("body")} label="Code" />
          <SingleMessageCodePanel body={body} loading={loadingBody} />
        </div>
      )}
    </div>
  );
}

// ── Single Message Iframe (auto-height, no internal scroll) ──────

function useIframeAutoHeight(
  iframeRef: React.RefObject<HTMLIFrameElement | null>,
  srcdoc: string,
  enabled = true,
) {
  const [height, setHeight] = useState(0);
  const [measured, setMeasured] = useState(false);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !enabled) return;

    setMeasured(false);
    setHeight(0);
    let mo: MutationObserver | null = null;
    let timers: ReturnType<typeof setTimeout>[] = [];
    let alive = true;

    const getHeight = (doc: Document) =>
      Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0);

    const sync = () => {
      if (!alive) return;
      try {
        const doc = iframe.contentDocument;
        if (!doc?.body) return;
        const h = getHeight(doc);
        if (h > 0) {
          setHeight(h);
          setMeasured(true);
        }
      } catch { /* cross-origin / detached */ }
    };

    const onLoad = () => {
      sync();
      try {
        const doc = iframe.contentDocument;
        if (!doc?.body) return;

        // Re-measure when images inside the email finish loading
        doc.body.addEventListener("load", sync, true); // capture — img load doesn't bubble

        // Re-measure on any DOM mutation (lazy-loaded content, style injection)
        mo = new MutationObserver(sync);
        mo.observe(doc.body, { childList: true, subtree: true, attributes: true });
      } catch { /* ignore */ }

      // Delayed re-measures to catch late-rendering content
      for (const ms of [150, 600, 1500]) {
        timers.push(setTimeout(sync, ms));
      }

      // Safety fallback: always reveal the iframe after 2s even if measurement failed
      timers.push(setTimeout(() => {
        if (!alive) return;
        setMeasured((prev) => {
          if (!prev) setHeight(300);
          return true;
        });
      }, 2000));
    };

    if (iframe.contentDocument?.readyState === "complete") {
      onLoad();
    } else {
      iframe.addEventListener("load", onLoad);
    }

    return () => {
      alive = false;
      iframe.removeEventListener("load", onLoad);
      try { iframe.contentDocument?.body?.removeEventListener("load", sync, true); } catch {}
      mo?.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [srcdoc, enabled]);

  return { height, measured };
}

// The body iframe is sandboxed without `allow-scripts`/`allow-popups`/
// `allow-top-navigation`, so anchor clicks inside it go nowhere. We have
// same-origin access, so intercept clicks from the parent and route
// external links through the OS default browser.
//
// NOTE: this in-document listener only fires on Chromium engines. WebKit
// (WKWebView — the macOS host window) never dispatches events to listeners
// on a sandboxed document lacking `allow-scripts`
// (https://bugs.webkit.org/show_bug.cgi?id=218086), so the REAL link-opening
// path on macOS is useIframeLinkOverlays below. This stays as a harmless
// belt-and-braces for engines that do dispatch.
function useIframeLinkOpener(
  iframeRef: React.RefObject<HTMLIFrameElement | null>,
  srcdoc: string,
  enabled = true,
) {
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !enabled) return;

    const onClick = (e: Event) => {
      const target = e.target as Element | null;
      const anchor = target?.closest?.("a[href], area[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = (anchor.getAttribute("href") ?? "").trim();
      // In-page anchors scroll within the iframe — leave them alone
      if (href.startsWith("#")) return;
      e.preventDefault();
      e.stopPropagation();
      if (/^(https?:|mailto:|tel:)/i.test(href)) {
        openUrl(href).catch((err) => console.error("[email] open link failed:", err));
      }
    };

    const attach = () => {
      try {
        iframe.contentDocument?.addEventListener("click", onClick, true);
      } catch { /* cross-origin / detached */ }
    };

    // The initial about:blank document reports readyState "complete" BEFORE
    // the srcdoc document replaces it — a listener attached then dies with
    // that document and links silently do nothing. Attach now (covers the
    // already-loaded case) AND on every load (covers the srcdoc swap);
    // addEventListener is idempotent per document.
    attach();
    iframe.addEventListener("load", attach);

    return () => {
      iframe.removeEventListener("load", attach);
      try { iframe.contentDocument?.removeEventListener("click", onClick, true); } catch {}
    };
  }, [srcdoc, enabled]);
}

type LinkRect = { left: number; top: number; width: number; height: number; href: string };

// WebKit never delivers input events to listeners on a sandboxed
// no-allow-scripts iframe document (WebKit bug 218086), and enabling
// `allow-scripts` alongside `allow-same-origin` would let a malicious email
// lift its own sandbox. Instead: read the anchor geometry through our
// same-origin access and float transparent click proxies in the PARENT
// document above the iframe. The iframe never scrolls internally
// (auto-height + scrolling="no"), so rects are stable relative to its box.
function useIframeLinkOverlays(
  iframeRef: React.RefObject<HTMLIFrameElement | null>,
  srcdoc: string,
  enabled = true,
): LinkRect[] {
  const [rects, setRects] = useState<LinkRect[]>([]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !enabled) {
      setRects([]);
      return;
    }

    const compute = () => {
      let out: LinkRect[] = [];
      try {
        const doc = iframe.contentDocument;
        if (!doc?.body) return;
        doc.querySelectorAll("a[href], area[href]").forEach((a) => {
          const href = (a.getAttribute("href") ?? "").trim();
          if (!/^(https?:|mailto:|tel:)/i.test(href)) return;
          for (const r of Array.from((a as HTMLElement).getClientRects())) {
            if (r.width < 1 || r.height < 1) continue;
            out.push({ left: r.left, top: r.top, width: r.width, height: r.height, href });
          }
        });
      } catch {
        out = [];
      }
      setRects((prev) => (JSON.stringify(prev) === JSON.stringify(out) ? prev : out));
    };

    const timers: number[] = [];
    const computeSoon = () => {
      compute();
      // Images load after `load` and reflow the body — re-measure.
      timers.push(window.setTimeout(compute, 600));
      timers.push(window.setTimeout(compute, 2000));
    };

    computeSoon();
    iframe.addEventListener("load", computeSoon);
    // Auto-height resizes the iframe after measurement — recompute then.
    const ro = new ResizeObserver(() => compute());
    ro.observe(iframe);

    return () => {
      iframe.removeEventListener("load", computeSoon);
      ro.disconnect();
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [srcdoc, enabled]);

  return rects;
}

function IframeLinkOverlays({ rects }: { rects: LinkRect[] }) {
  if (rects.length === 0) return null;
  return (
    <div className="comp-email-message-viewer__link-overlays absolute inset-0 pointer-events-none">
      {rects.map((r, i) => (
        <div
          key={`${i}-${r.href}`}
          className="comp-email-message-viewer__link-overlay absolute pointer-events-auto cursor-pointer"
          style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
          title={r.href}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            openUrl(r.href).catch((err) => console.error("[email] open link failed:", err));
          }}
        />
      ))}
    </div>
  );
}

function SingleMessageIframe({ srcdoc, isDark }: { srcdoc: string; isDark: boolean }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const { height, measured } = useIframeAutoHeight(iframeRef, srcdoc);
  useIframeLinkOpener(iframeRef, srcdoc);
  const linkRects = useIframeLinkOverlays(iframeRef, srcdoc);

  return (
    <div className="relative">
      <iframe
        key={isDark ? "email-body-dark" : "email-body-light"}
        ref={iframeRef}
        className="comp-email-message-viewer__body block w-full border-0 bg-transparent"
        srcDoc={srcdoc}
        sandbox="allow-same-origin"
        scrolling="no"
        title="Email body"
        style={{ height, overflow: "hidden", opacity: measured ? 1 : 0 }}
      />
      <IframeLinkOverlays rects={linkRects} />
    </div>
  );
}

// ── Thread Message Item ───────────────────────────────────────────

function ThreadMessageItem({
  msg,
  isCollapsed,
  onToggle,
  body,
  isDark,
  onDownload,
}: {
  msg: Message;
  isCollapsed: boolean;
  onToggle: () => void;
  body: MessageBody | null;
  isDark: boolean;
  onDownload: (att: Attachment) => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const fromName = senderName(msg.fromName, msg.fromAddress);
  const srcdoc = useEmailSrcdoc(body, isDark, true, String(msg.id));
  const { height: iframeHeight, measured } = useIframeAutoHeight(iframeRef, srcdoc, !isCollapsed);
  useIframeLinkOpener(iframeRef, srcdoc, !isCollapsed);
  const linkRects = useIframeLinkOverlays(iframeRef, srcdoc, !isCollapsed);

  // Load this message's attachments once expanded, to show under the body.
  const getAttachments = useEmailStore((s) => s.getAttachments);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  useEffect(() => {
    if (isCollapsed || !msg.hasAttachments) {
      setAttachments([]);
      return;
    }
    let cancelled = false;
    getAttachments(msg.id)
      .then((a) => { if (!cancelled) setAttachments(a); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [msg.id, msg.hasAttachments, isCollapsed, getAttachments]);

  if (isCollapsed) {
    return (
      <button
        className="comp-email-message-viewer__thread-message comp-email-message-viewer__thread-message--collapsed w-full text-left px-5 py-2 hover:bg-foreground/[0.03] flex items-center gap-2 border-b-[0.5px] border-border/30"
        onClick={onToggle}
      >
        {!msg.isSeen && (
          <div className="comp-email-message-viewer__unread-dot shrink-0 w-1.5 h-1.5 rounded-full bg-primary" />
        )}
        <span
          className={`comp-email-message-viewer__thread-sender shrink-0 text-sm truncate max-w-[140px] ${
            !msg.isSeen ? "font-semibold text-foreground" : "text-foreground/70"
          }`}
        >
          {fromName}
        </span>
        <span className="comp-email-message-viewer__thread-snippet text-sm text-foreground/35 truncate flex-1">
          {msg.snippet || ""}
        </span>
        <span className="comp-email-message-viewer__thread-date text-xs text-muted-foreground shrink-0 tabular-nums">
          {formatShortDate(msg.date)}
        </span>
      </button>
    );
  }

  return (
    <div className="comp-email-message-viewer__thread-message comp-email-message-viewer__thread-message--expanded border-b-[0.5px] border-border">
      {/* Expanded header */}
      <button
        className="comp-email-message-viewer__thread-header w-full text-left px-5 pt-4 pb-2 hover:bg-foreground/[0.02] flex items-start gap-3"
        onClick={onToggle}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2">
            {!msg.isSeen && (
              <div className="comp-email-message-viewer__unread-dot shrink-0 w-1.5 h-1.5 rounded-full bg-primary self-center" />
            )}
            <span className={`comp-email-message-viewer__thread-sender ${!msg.isSeen ? "font-semibold" : "font-medium"} text-foreground`}>
              {fromName}
            </span>
            {msg.fromName && msg.fromAddress && (
              <span className="text-foreground/30 text-xs truncate">
                &lt;{msg.fromAddress}&gt;
              </span>
            )}
            <span className="comp-email-message-viewer__thread-date text-xs text-muted-foreground ml-auto shrink-0 tabular-nums">
              {formatShortDate(msg.date)}
            </span>
          </div>
          <div className="comp-email-message-viewer__thread-meta text-xs text-foreground/40 mt-0.5">
            To: {parseAddresses(msg.toAddresses)}
            {msg.ccAddresses && <span> &middot; Cc: {parseAddresses(msg.ccAddresses)}</span>}
          </div>
        </div>
      </button>

      {/* Body */}
      <div className="comp-email-message-viewer__thread-body px-5 pb-4">
        {body && hasBodyContent(body) ? (
          <div className="relative">
            <iframe
              key={srcdoc.length}
              ref={iframeRef}
              className="comp-email-message-viewer__thread-body-frame block w-full border-0 rounded"
              srcDoc={srcdoc}
              sandbox="allow-same-origin"
              scrolling="no"
              title={`Message from ${fromName}`}
              style={{ height: iframeHeight, overflow: "hidden", opacity: measured ? 1 : 0 }}
            />
            <IframeLinkOverlays rects={linkRects} />
          </div>
        ) : body ? (
          <div className="comp-email-message-viewer__thread-body-empty py-4 text-foreground/70">
            (no content)
          </div>
        ) : (
          <div className="relative h-20">
            <LoadingSpinner label="Loading…" />
          </div>
        )}
        <MessageAttachments attachments={attachments} onDownload={onDownload} />
      </div>
    </div>
  );
}

// ── Thread Calendar View ──────────────────────────────────────────

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

interface CalendarCell {
  day: number | null;
  dateKey: string | null;
  messages: Message[];
}

function ThreadCalendarView({
  messages,
  threadBodies,
  onMessageClick,
  isDark,
}: {
  messages: Message[];
  threadBodies: Record<number, MessageBody | null>;
  onMessageClick: (msgId: number) => void;
  isDark: boolean;
}) {
  const [calHeight, setCalHeight] = useAtom(emailCalendarHeightAtom);
  const [bodyPos, setBodyPos] = useAtom(emailCalendarBodyPosAtom);
  const [selectedMsgId, setSelectedMsgId] = useState<number | null>(null);

  // Auto-select the latest (first) message when messages change
  useEffect(() => {
    if (messages.length > 0) {
      const latestId = messages[0].id;
      setSelectedMsgId(latestId);
      onMessageClick(latestId);
    } else {
      setSelectedMsgId(null);
    }
  }, [messages]);

  const { size: panelSize, handleProps } = useResize({
    defaultSize: calHeight,
    min: 100,
    max: 600,
    edge: bodyPos === "bottom" ? "bottom" : "top",
    onResizeEnd: setCalHeight,
  });

  // Group messages by YYYY-MM-DD
  const messagesByDate = useMemo(() => {
    const map = new Map<string, Message[]>();
    for (const msg of messages) {
      if (!msg.date) continue;
      const d = new Date(msg.date);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const arr = map.get(key);
      if (arr) arr.push(msg); else map.set(key, [msg]);
    }
    return map;
  }, [messages]);

  // Get month range (earliest to latest message)
  const monthRange = useMemo(() => {
    if (messages.length === 0) return [];
    let minDate = new Date(messages[0].date || Date.now());
    let maxDate = new Date(messages[0].date || Date.now());
    for (const msg of messages) {
      if (!msg.date) continue;
      const d = new Date(msg.date);
      if (d < minDate) minDate = d;
      if (d > maxDate) maxDate = d;
    }

    const months: { year: number; month: number; hasMessages: boolean }[] = [];
    let y = minDate.getFullYear();
    let m = minDate.getMonth();
    const endY = maxDate.getFullYear();
    const endM = maxDate.getMonth();

    while (y < endY || (y === endY && m <= endM)) {
      let hasMessages = false;
      const daysInMonth = new Date(y, m + 1, 0).getDate();
      for (let d = 1; d <= daysInMonth; d++) {
        const key = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        if (messagesByDate.has(key)) { hasMessages = true; break; }
      }
      months.push({ year: y, month: m, hasMessages });
      m++;
      if (m > 11) { m = 0; y++; }
    }
    return months;
  }, [messages, messagesByDate]);

  const handleCalMessageClick = useCallback((msgId: number) => {
    setSelectedMsgId(msgId);
    onMessageClick(msgId);
  }, [onMessageClick]);

  const selectedMsg = messages.find((m) => m.id === selectedMsgId) ?? null;
  const selectedBody = selectedMsgId != null ? (threadBodies[selectedMsgId] ?? null) : null;
  const selectedSrcdoc = useEmailSrcdoc(selectedBody, isDark, true, String(selectedMsgId ?? ""));

  const posToggle = (
    <button
      onClick={() => setBodyPos(bodyPos === "bottom" ? "top" : "bottom")}
      className={`comp-email-calendar-view__pos-toggle absolute left-2 z-10 flex items-center justify-center w-5 h-5 rounded hover:bg-foreground/10 text-foreground/30 hover:text-foreground/60 ${
        bodyPos === "bottom" ? "bottom-2" : "top-2"
      }`}
      title={bodyPos === "bottom" ? "Move body to top" : "Move body to bottom"}
    >
      <ArrowDownUp size={11} />
    </button>
  );

  const calendarPanel = (
    <div className="comp-email-calendar-view relative flex flex-col overflow-y-auto min-h-0 p-3" style={{ height: panelSize }}>
      {posToggle}
      {monthRange.map(({ year, month, hasMessages }) =>
        hasMessages ? (
          <CalendarMonth
            key={`${year}-${month}`}
            year={year}
            month={month}
            messagesByDate={messagesByDate}
            onMessageClick={handleCalMessageClick}
            selectedMsgId={selectedMsgId}
          />
        ) : (
          <div
            key={`${year}-${month}`}
            className="comp-email-calendar-view__skip flex items-center gap-2 py-3 px-2 text-xs text-foreground/30"
          >
            <span className="flex-1 border-t border-border/30" />
            <span>{MONTH_NAMES[month]} {year}</span>
            <span className="flex-1 border-t border-border/30" />
          </div>
        )
      )}
    </div>
  );

  const bodyPanel = (
    <div className="comp-email-calendar-view__body flex flex-col flex-1 min-h-0 overflow-hidden">
      {selectedMsg ? (
        <>
          <div className="comp-email-calendar-view__body-header shrink-0 flex items-center gap-2 px-4 py-2 border-b-[0.5px] border-border">
            <span className="comp-email-calendar-view__body-sender text-xs font-medium truncate">
              {senderName(selectedMsg.fromName, selectedMsg.fromAddress)}
            </span>
            <span className="comp-email-calendar-view__body-date text-[10px] text-foreground/40 shrink-0 tabular-nums">
              {formatShortDate(selectedMsg.date)}
            </span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            {selectedBody ? (
              <CalendarBodyIframe srcdoc={selectedSrcdoc} />
            ) : (
              <div className="relative h-20">
                <LoadingSpinner label="Loading…" />
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="flex-1 flex items-center justify-center">
          <p className="text-xs text-foreground/20">Select an email from the calendar</p>
        </div>
      )}
    </div>
  );

  return (
    <div className="comp-email-calendar-view__split flex flex-col flex-1 min-h-0">
      {bodyPos === "bottom" ? (
        <>
          {calendarPanel}
          <div className="relative shrink-0 bg-header-border h-px">
            <ResizeHandle edge="bottom" {...handleProps} />
          </div>
          {bodyPanel}
        </>
      ) : (
        <>
          {bodyPanel}
          <div className="relative shrink-0 bg-header-border h-px">
            <ResizeHandle edge="top" {...handleProps} />
          </div>
          {calendarPanel}
        </>
      )}
    </div>
  );
}

// ── Drag badge helpers ─────────────────────────────────────────────

let _emailDragCanvas: HTMLCanvasElement | null = null;

function _ensureDragCanvas(): HTMLCanvasElement {
  if (!_emailDragCanvas) {
    _emailDragCanvas = document.createElement("canvas");
    _emailDragCanvas.style.position = "fixed";
    _emailDragCanvas.style.left = "-9999px";
    _emailDragCanvas.style.top = "-9999px";
    document.body.appendChild(_emailDragCanvas);
  }
  return _emailDragCanvas;
}

function _roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function setEmailDragBadge(e: React.DragEvent, count: number) {
  const canvas = _ensureDragCanvas();
  const dpr = 2;
  const ctx = canvas.getContext("2d")!;
  const countStr = String(count);
  const fontSize = 12;
  ctx.font = `600 ${fontSize * dpr}px system-ui, -apple-system, sans-serif`;
  const textMetrics = ctx.measureText(countStr);
  const padX = 10 * dpr;
  const gap = 6 * dpr;
  const plusR = 9 * dpr;
  const h = 28 * dpr;
  const w = Math.ceil(padX + textMetrics.width + gap + plusR * 2 + padX);
  canvas.width = w;
  canvas.height = h;
  canvas.style.width = `${w / dpr}px`;
  canvas.style.height = `${h / dpr}px`;
  _roundRect(ctx, 0, 0, w, h, 6 * dpr);
  ctx.fillStyle = "#262626";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = dpr;
  ctx.stroke();
  ctx.fillStyle = "#e4e4e7";
  ctx.font = `600 ${fontSize * dpr}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(countStr, padX, h / 2 + dpr * 0.5);
  const cx = padX + textMetrics.width + gap + plusR;
  const cy = h / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, plusR, 0, Math.PI * 2);
  ctx.fillStyle = "#22c55e";
  ctx.fill();
  const plusSize = 5 * dpr;
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 1.5 * dpr;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - plusSize, cy);
  ctx.lineTo(cx + plusSize, cy);
  ctx.moveTo(cx, cy - plusSize);
  ctx.lineTo(cx, cy + plusSize);
  ctx.stroke();
  e.dataTransfer.setDragImage(canvas, w / (dpr * 2), h / (dpr * 2));
}

// ── Attachment helpers ─────────────────────────────────────────────

/** Represents either a DB attachment or an image URL extracted from HTML */
interface AttachmentItem {
  kind: "db" | "image-url";
  id: string;                // DB id or URL hash
  filename: string;
  mimeType: string;
  size: number;              // 0 for image URLs
  isInline: boolean;
  url?: string;              // only for image-url kind
  dbAttachment?: Attachment; // only for db kind
}

/** Extract image URLs from HTML body. Skips data: URIs and cid: references. */
function extractImageUrls(html: string | null): { url: string; filename: string }[] {
  if (!html) return [];
  const imgs = parseInertHtml(html).content.querySelectorAll("img");
  const result: { url: string; filename: string }[] = [];
  const seen = new Set<string>();
  for (const img of Array.from(imgs)) {
    const src = img.getAttribute("src");
    if (!src || src.startsWith("cid:") || src.startsWith("data:") || seen.has(src)) continue;
    seen.add(src);
    // Extract filename from URL path
    let filename: string;
    try {
      const pathname = new URL(src).pathname;
      filename = pathname.split("/").pop() || src;
    } catch {
      filename = src.split("/").pop()?.split("?")[0] || src;
    }
    result.push({ url: src, filename });
  }
  return result;
}

type AttachmentCategory = "attachment" | "inline" | "url";

function categorizeItem(item: AttachmentItem): AttachmentCategory {
  if (item.kind === "image-url") return "url";
  if (item.isInline) return "inline";
  return "attachment";
}

const CATEGORY_LABELS: Record<AttachmentCategory, string> = {
  attachment: "Attachments",
  inline: "Inline",
  url: "URLs",
};

const CATEGORY_ORDER: AttachmentCategory[] = ["attachment", "inline", "url"];

// ── Thread Attachments Panel ──────────────────────────────────────

function ThreadAttachmentsPanel({
  messages,
  onDownload,
  threadBodies,
}: {
  messages: Message[];
  onDownload: (att: Attachment) => void;
  threadBodies: Record<number, MessageBody | null>;
}) {
  const [layout, setLayout] = useState<"card" | "list">("card");
  const [dbAttachments, setDbAttachments] = useState<Record<number, Attachment[]>>({});
  const [dbLoaded, setDbLoaded] = useState(false);
  const getAttachments = useEmailStore((s) => s.getAttachments);
  const { handleDragOut } = useEmailDragOut();

  // ── Lasso selection state ──
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [lasso, setLasso] = useState<{ startX: number; startY: number; endX: number; endY: number } | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  // Clear selection when layout changes
  useEffect(() => { setSelected(new Set()); }, [layout]);

  function toDragItem(item: AttachmentItem): EmailAttachmentDragItem | null {
    if (item.kind !== "db" || !item.dbAttachment) return null;
    return { id: item.dbAttachment.id, name: item.filename, mimeType: item.mimeType, size: item.size };
  }

  function onItemDragStart(e: React.DragEvent, item: AttachmentItem) {
    const drag = toDragItem(item);
    if (!drag) return;
    e.dataTransfer.effectAllowed = "copy";
    // If this item is part of a multi-selection, drag all selected db items
    if (selectedRef.current.has(item.id) && selectedRef.current.size > 1) {
      const allDragItems: EmailAttachmentDragItem[] = [];
      for (const entry of grouped.all) {
        if (selectedRef.current.has(entry.item.id)) {
          const d = toDragItem(entry.item);
          if (d) allDragItems.push(d);
        }
      }
      if (allDragItems.length > 0) {
        setEmailDragBadge(e, allDragItems.length);
        handleDragOut(allDragItems);
        return;
      }
    }
    handleDragOut([drag]);
  }

  function onCategoryDragStart(e: React.DragEvent, items: { item: AttachmentItem; msg: Message }[]) {
    const dragItems = items.map(({ item }) => toDragItem(item)).filter(Boolean) as EmailAttachmentDragItem[];
    if (dragItems.length === 0) { e.preventDefault(); return; }
    e.dataTransfer.effectAllowed = "copy";
    handleDragOut(dragItems);
  }

  // ── Lasso mousedown handler ──
  const handleLassoMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-att-card], button, a, img")) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const additive = e.metaKey || e.ctrlKey;
    const baseSelection = additive ? [...selectedRef.current] : [];
    let dragging = false;
    document.body.style.userSelect = "none";

    const onMouseMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!dragging && Math.abs(dx) + Math.abs(dy) < 4) return;
      dragging = true;
      const next = { startX, startY, endX: ev.clientX, endY: ev.clientY };
      setLasso(next);
      const selRect = {
        left: Math.min(next.startX, next.endX),
        top: Math.min(next.startY, next.endY),
        right: Math.max(next.startX, next.endX),
        bottom: Math.max(next.startY, next.endY),
      };
      const container = contentRef.current;
      if (!container) return;
      const elements = container.querySelectorAll("[data-att-card]");
      const lassoIds: string[] = [];
      elements.forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.left < selRect.right && r.right > selRect.left && r.top < selRect.bottom && r.bottom > selRect.top) {
          const id = (el as HTMLElement).dataset.attCard;
          if (id) lassoIds.push(id);
        }
      });
      setSelected(new Set([...baseSelection, ...lassoIds]));
    };

    const onMouseUp = () => {
      if (!dragging && !additive) setSelected(new Set());
      setLasso(null);
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  }, []);

  // Query DB attachments only for messages with bodyFetched (instant, no IMAP)
  useEffect(() => {
    let cancelled = false;
    const fetched = messages.filter((m) => m.bodyFetched);
    if (fetched.length === 0) {
      setDbAttachments({});
      setDbLoaded(true);
      return;
    }
    Promise.all(
      fetched.map((m) =>
        getAttachments(m.id)
          .then((atts) => [m.id, atts] as const)
          .catch((): readonly [number, Attachment[]] => [m.id, []])
      )
    ).then((results) => {
      if (cancelled) return;
      const map: Record<number, Attachment[]> = {};
      for (const [id, atts] of results) {
        if (atts.length > 0) map[id] = atts;
      }
      setDbAttachments(map);
      setDbLoaded(true);
    });
    return () => { cancelled = true; };
  }, [messages, getAttachments]);

  // Build unified list and group by category
  const grouped = useMemo(() => {
    const all: { item: AttachmentItem; msg: Message }[] = [];
    const seenUrls = new Set<string>();

    for (const msg of messages) {
      const dbAtts = dbAttachments[msg.id];
      if (dbAtts) {
        for (const att of dbAtts) {
          all.push({
            item: {
              kind: "db",
              id: `db-${att.id}`,
              filename: att.filename || "attachment",
              mimeType: att.mimeType,
              size: att.size,
              isInline: att.isInline,
              dbAttachment: att,
            },
            msg,
          });
        }
      }
      const body = threadBodies[msg.id];
      if (body?.bodyHtml) {
        for (const { url, filename } of extractImageUrls(body.bodyHtml)) {
          if (seenUrls.has(url)) continue;
          seenUrls.add(url);
          all.push({
            item: { kind: "image-url", id: `url-${url}`, filename, mimeType: "image/*", size: 0, isInline: true, url },
            msg,
          });
        }
      }
    }

    const byCategory: Record<AttachmentCategory, { item: AttachmentItem; msg: Message }[]> = {
      attachment: [], inline: [], url: [],
    };
    for (const entry of all) {
      byCategory[categorizeItem(entry.item)].push(entry);
    }
    return { all, byCategory };
  }, [messages, dbAttachments, threadBodies]);

  // Remote URL images route through the host remote-media cache (rpresource://),
  // scoped to each item's owning message id so they share the body's cache.
  const remoteImages = useMemo(() => {
    const out: { url: string; resourceId: string }[] = [];
    for (const { item, msg } of grouped.all) {
      if (item.kind === "image-url" && item.url) {
        out.push({ url: item.url, resourceId: String(msg.id) });
      }
    }
    return out;
  }, [grouped]);
  const resolvedImages = useResolvedAttachmentImages(remoteImages);

  if (!dbLoaded) {
    return (
      <div className="comp-email-attachments-panel flex-1 flex items-center justify-center min-h-0">
        <LoadingSpinner label="Loading attachments..." />
      </div>
    );
  }

  if (grouped.all.length === 0) {
    return (
      <div className="comp-email-attachments-panel flex-1 flex items-center justify-center min-h-0">
        <div className="text-center">
          <Paperclip size={24} className="mx-auto opacity-[0.06] mb-2" />
          <p className="opacity-30">No attachments in this conversation</p>
        </div>
      </div>
    );
  }

  function handleItemClick(e: React.MouseEvent, item: AttachmentItem) {
    if (e.metaKey || e.ctrlKey) {
      // Cmd/Ctrl+click: toggle in selection, don't download
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(item.id)) next.delete(item.id); else next.add(item.id);
        return next;
      });
      return;
    }
    setSelected(new Set());
    if (item.kind === "db" && item.dbAttachment) {
      onDownload(item.dbAttachment);
    } else if (item.kind === "image-url" && item.url) {
      openImageAddress(item.url);
    }
  }

  const catIcon = (cat: AttachmentCategory) =>
    cat === "attachment" ? <File size={11} className="text-foreground/30" />
    : cat === "inline" ? <ImageIcon size={11} className="text-foreground/30" />
    : <Link2 size={11} className="text-foreground/30" />;

  return (
    <div className="comp-email-attachments-panel flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Header */}
      <div className="comp-email-attachments-panel__header shrink-0 flex items-center gap-2 px-3 py-1.5 border-b-[0.5px] border-border">
        <span className="text-xs text-foreground/50">
          {grouped.all.length} item{grouped.all.length !== 1 ? "s" : ""}
          {selected.size > 0 && ` · ${selected.size} selected`}
        </span>
        <div className="flex-1" />
        <div className="comp-email-attachments-panel__layout-toggle flex items-center border border-border/50 rounded-md overflow-hidden">
          <button
            onClick={() => setLayout("card")}
            className={`flex items-center justify-center w-6 h-5 ${
              layout === "card" ? "bg-foreground/10 text-foreground" : "text-foreground/40 hover:text-foreground/60"
            }`}
            title="Card view"
          >
            <LayoutGrid size={11} />
          </button>
          <button
            onClick={() => setLayout("list")}
            className={`flex items-center justify-center w-6 h-5 ${
              layout === "list" ? "bg-foreground/10 text-foreground" : "text-foreground/40 hover:text-foreground/60"
            }`}
            title="List view"
          >
            <List size={11} />
          </button>
        </div>
      </div>

      {/* Content — grouped by category */}
      <div ref={contentRef} onMouseDown={handleLassoMouseDown} className="comp-email-attachments-panel__content flex-1 overflow-y-auto p-3">
        {CATEGORY_ORDER.map((cat) => {
          const items = grouped.byCategory[cat];
          if (items.length === 0) return null;
          return (
            <div key={cat} className="comp-email-attachments-panel__category mb-4 last:mb-0">
              <div
                className="comp-email-attachments-panel__category-header flex items-center gap-1.5 mb-2 text-xs text-foreground/40 font-medium"
                draggable={items.some(({ item }) => item.kind === "db")}
                onDragStart={(e) => onCategoryDragStart(e, items)}
              >
                {catIcon(cat)}
                <span>{CATEGORY_LABELS[cat]}</span>
                <span className="text-foreground/25">({items.length})</span>
                {items.some(({ item }) => item.kind === "db") && (
                  <GripVertical size={11} className="text-foreground/25 cursor-grab ml-auto" />
                )}
              </div>
              {layout === "card" ? (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2">
                  {items.map(({ item, msg }) => (
                    <button
                      key={item.id}
                      data-att-card={item.id}
                      onClick={(e) => handleItemClick(e, item)}
                      draggable={item.kind === "db"}
                      onDragStart={(e) => onItemDragStart(e, item)}
                      className={`comp-email-attachments-panel__card flex flex-col gap-1.5 p-3 rounded-lg border text-left overflow-hidden min-w-0 ${
                        selected.has(item.id)
                          ? "ring-1 ring-selection-border bg-selection border-selection-border"
                          : "bg-foreground/[0.02] hover:bg-foreground/[0.05] border-border/40"
                      }`}
                    >
                      {item.kind === "image-url" && item.url ? (
                        <img src={resolvedImages.get(item.url) ?? TRANSPARENT_PIXEL} alt={item.filename} className="w-full h-20 object-cover rounded border border-border/20 mb-1" loading="lazy" draggable={false} />
                      ) : (
                        <div className="flex items-center gap-2 min-w-0">
                          <File size={14} className="shrink-0 text-foreground/40" />
                          <span className="truncate font-medium text-foreground/80">{item.filename}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-xs text-foreground/40 min-w-0">
                        {item.size > 0 && <span className="shrink-0">{formatFileSize(item.size)}</span>}
                        <span className="truncate">{item.kind === "image-url" ? item.filename : item.mimeType}</span>
                      </div>
                      <div className="text-xs text-foreground/30 truncate">
                        {senderName(msg.fromName, msg.fromAddress)} &middot; {formatShortDate(msg.date)}
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col">
                  {items.map(({ item, msg }) => (
                    <button
                      key={item.id}
                      data-att-card={item.id}
                      onClick={(e) => handleItemClick(e, item)}
                      draggable={item.kind === "db"}
                      onDragStart={(e) => onItemDragStart(e, item)}
                      className={`comp-email-attachments-panel__list-item flex items-center gap-3 px-2 py-1.5 rounded-md text-left min-w-0 ${
                        selected.has(item.id)
                          ? "ring-1 ring-selection-border bg-selection"
                          : "hover:bg-foreground/[0.04]"
                      }`}
                    >
                      {item.kind === "image-url" && item.url ? (
                        <img src={resolvedImages.get(item.url) ?? TRANSPARENT_PIXEL} alt="" className="shrink-0 w-5 h-5 object-cover rounded" loading="lazy" draggable={false} />
                      ) : (
                        <File size={13} className="shrink-0 text-foreground/40" />
                      )}
                      <span className="truncate flex-1 text-foreground/80">{item.filename}</span>
                      {item.size > 0 && <span className="text-xs text-foreground/40 shrink-0">{formatFileSize(item.size)}</span>}
                      <span className="text-xs text-foreground/30 truncate max-w-[120px] shrink-0">
                        {senderName(msg.fromName, msg.fromAddress)}
                      </span>
                      <Download size={11} className="shrink-0 text-foreground/30" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {/* Lasso selection box */}
      {lasso && (
        <div
          className="fixed z-50 rounded-sm border border-selection-border bg-selection pointer-events-none"
          style={{
            left: Math.min(lasso.startX, lasso.endX),
            top: Math.min(lasso.startY, lasso.endY),
            width: Math.abs(lasso.endX - lasso.startX),
            height: Math.abs(lasso.endY - lasso.startY),
          }}
        />
      )}
    </div>
  );
}

// ── Single Message Attachments Panel ──────────────────────────────

function SingleMessageAttachmentsPanel({
  attachments,
  body,
  onDownload,
  loading,
  resourceId,
}: {
  attachments: Attachment[];
  body: MessageBody | null;
  onDownload: (att: Attachment) => void;
  loading: boolean;
  /** Owning message id — scopes the remote-media cache (shared with the body). */
  resourceId: string;
}) {
  const [layout, setLayout] = useState<"card" | "list">("card");
  const { handleDragOut } = useEmailDragOut();

  // ── Lasso selection state ──
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [lasso, setLasso] = useState<{ startX: number; startY: number; endX: number; endY: number } | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  // Clear selection when layout changes
  useEffect(() => { setSelected(new Set()); }, [layout]);

  function toDragItem(item: AttachmentItem): EmailAttachmentDragItem | null {
    if (item.kind !== "db" || !item.dbAttachment) return null;
    return { id: item.dbAttachment.id, name: item.filename, mimeType: item.mimeType, size: item.size };
  }

  function onItemDragStart(e: React.DragEvent, item: AttachmentItem) {
    const drag = toDragItem(item);
    if (!drag) return;
    e.dataTransfer.effectAllowed = "copy";
    // If this item is part of a multi-selection, drag all selected db items
    if (selectedRef.current.has(item.id) && selectedRef.current.size > 1) {
      const allDragItems: EmailAttachmentDragItem[] = [];
      for (const entry of grouped.all) {
        if (selectedRef.current.has(entry.id)) {
          const d = toDragItem(entry);
          if (d) allDragItems.push(d);
        }
      }
      if (allDragItems.length > 0) {
        setEmailDragBadge(e, allDragItems.length);
        handleDragOut(allDragItems);
        return;
      }
    }
    handleDragOut([drag]);
  }

  function onCategoryDragStart(e: React.DragEvent, items: AttachmentItem[]) {
    const dragItems = items.map((item) => toDragItem(item)).filter(Boolean) as EmailAttachmentDragItem[];
    if (dragItems.length === 0) { e.preventDefault(); return; }
    e.dataTransfer.effectAllowed = "copy";
    handleDragOut(dragItems);
  }

  // ── Lasso mousedown handler ──
  const handleLassoMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-att-card], button, a, img")) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const additive = e.metaKey || e.ctrlKey;
    const baseSelection = additive ? [...selectedRef.current] : [];
    let dragging = false;
    document.body.style.userSelect = "none";

    const onMouseMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!dragging && Math.abs(dx) + Math.abs(dy) < 4) return;
      dragging = true;
      const next = { startX, startY, endX: ev.clientX, endY: ev.clientY };
      setLasso(next);
      const selRect = {
        left: Math.min(next.startX, next.endX),
        top: Math.min(next.startY, next.endY),
        right: Math.max(next.startX, next.endX),
        bottom: Math.max(next.startY, next.endY),
      };
      const container = contentRef.current;
      if (!container) return;
      const elements = container.querySelectorAll("[data-att-card]");
      const lassoIds: string[] = [];
      elements.forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.left < selRect.right && r.right > selRect.left && r.top < selRect.bottom && r.bottom > selRect.top) {
          const id = (el as HTMLElement).dataset.attCard;
          if (id) lassoIds.push(id);
        }
      });
      setSelected(new Set([...baseSelection, ...lassoIds]));
    };

    const onMouseUp = () => {
      if (!dragging && !additive) setSelected(new Set());
      setLasso(null);
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  }, []);

  const grouped = useMemo(() => {
    const all: AttachmentItem[] = [];
    for (const att of attachments) {
      all.push({
        kind: "db",
        id: `db-${att.id}`,
        filename: att.filename || "attachment",
        mimeType: att.mimeType,
        size: att.size,
        isInline: att.isInline,
        dbAttachment: att,
      });
    }
    if (body?.bodyHtml) {
      const seenUrls = new Set<string>();
      for (const { url, filename } of extractImageUrls(body.bodyHtml)) {
        if (seenUrls.has(url)) continue;
        seenUrls.add(url);
        all.push({ kind: "image-url", id: `url-${url}`, filename, mimeType: "image/*", size: 0, isInline: true, url });
      }
    }
    const byCategory: Record<AttachmentCategory, AttachmentItem[]> = { attachment: [], inline: [], url: [] };
    for (const item of all) byCategory[categorizeItem(item)].push(item);
    return { all, byCategory };
  }, [attachments, body]);

  // Remote URL images route through the host remote-media cache (rpresource://),
  // never the raw remote URL (host CSP img-src blocks https:/http:).
  const remoteImages = useMemo(() => {
    const out: { url: string; resourceId: string }[] = [];
    for (const item of grouped.all) {
      if (item.kind === "image-url" && item.url) {
        out.push({ url: item.url, resourceId });
      }
    }
    return out;
  }, [grouped, resourceId]);
  const resolvedImages = useResolvedAttachmentImages(remoteImages);

  if (loading) {
    return (
      <div className="comp-email-attachments-panel flex-1 flex items-center justify-center min-h-0">
        <LoadingSpinner label="Loading attachments..." />
      </div>
    );
  }

  if (grouped.all.length === 0) {
    return (
      <div className="comp-email-attachments-panel flex-1 flex items-center justify-center min-h-0">
        <div className="text-center">
          <Paperclip size={24} className="mx-auto opacity-[0.06] mb-2" />
          <p className="opacity-30">No attachments</p>
        </div>
      </div>
    );
  }

  function handleItemClick(e: React.MouseEvent, item: AttachmentItem) {
    if (e.metaKey || e.ctrlKey) {
      // Cmd/Ctrl+click: toggle in selection, don't download
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(item.id)) next.delete(item.id); else next.add(item.id);
        return next;
      });
      return;
    }
    setSelected(new Set());
    if (item.kind === "db" && item.dbAttachment) {
      onDownload(item.dbAttachment);
    } else if (item.kind === "image-url" && item.url) {
      openImageAddress(item.url);
    }
  }

  const catIcon = (cat: AttachmentCategory) =>
    cat === "attachment" ? <File size={11} className="text-foreground/30" />
    : cat === "inline" ? <ImageIcon size={11} className="text-foreground/30" />
    : <Link2 size={11} className="text-foreground/30" />;

  return (
    <div className="comp-email-attachments-panel flex-1 flex flex-col min-h-0 overflow-hidden">
      <div className="comp-email-attachments-panel__header shrink-0 flex items-center gap-2 px-3 py-1.5 border-b-[0.5px] border-border">
        <span className="text-xs text-foreground/50">
          {grouped.all.length} item{grouped.all.length !== 1 ? "s" : ""}
          {selected.size > 0 && ` · ${selected.size} selected`}
        </span>
        <div className="flex-1" />
        <div className="comp-email-attachments-panel__layout-toggle flex items-center border border-border/50 rounded-md overflow-hidden">
          <button
            onClick={() => setLayout("card")}
            className={`flex items-center justify-center w-6 h-5 ${
              layout === "card" ? "bg-foreground/10 text-foreground" : "text-foreground/40 hover:text-foreground/60"
            }`}
            title="Card view"
          >
            <LayoutGrid size={11} />
          </button>
          <button
            onClick={() => setLayout("list")}
            className={`flex items-center justify-center w-6 h-5 ${
              layout === "list" ? "bg-foreground/10 text-foreground" : "text-foreground/40 hover:text-foreground/60"
            }`}
            title="List view"
          >
            <List size={11} />
          </button>
        </div>
      </div>
      <div ref={contentRef} onMouseDown={handleLassoMouseDown} className="comp-email-attachments-panel__content flex-1 overflow-y-auto p-3">
        {CATEGORY_ORDER.map((cat) => {
          const items = grouped.byCategory[cat];
          if (items.length === 0) return null;
          return (
            <div key={cat} className="comp-email-attachments-panel__category mb-4 last:mb-0">
              <div
                className="comp-email-attachments-panel__category-header flex items-center gap-1.5 mb-2 text-xs text-foreground/40 font-medium"
                draggable={items.some((item) => item.kind === "db")}
                onDragStart={(e) => onCategoryDragStart(e, items)}
              >
                {catIcon(cat)}
                <span>{CATEGORY_LABELS[cat]}</span>
                <span className="text-foreground/25">({items.length})</span>
                {items.some((item) => item.kind === "db") && (
                  <GripVertical size={11} className="text-foreground/25 cursor-grab ml-auto" />
                )}
              </div>
              {layout === "card" ? (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2">
                  {items.map((item) => (
                    <button
                      key={item.id}
                      data-att-card={item.id}
                      onClick={(e) => handleItemClick(e, item)}
                      draggable={item.kind === "db"}
                      onDragStart={(e) => onItemDragStart(e, item)}
                      className={`comp-email-attachments-panel__card flex flex-col gap-1.5 p-3 rounded-lg border text-left overflow-hidden min-w-0 ${
                        selected.has(item.id)
                          ? "ring-1 ring-selection-border bg-selection border-selection-border"
                          : "bg-foreground/[0.02] hover:bg-foreground/[0.05] border-border/40"
                      }`}
                    >
                      {item.kind === "image-url" && item.url ? (
                        <img src={resolvedImages.get(item.url) ?? TRANSPARENT_PIXEL} alt={item.filename} className="w-full h-20 object-cover rounded border border-border/20 mb-1" loading="lazy" draggable={false} />
                      ) : (
                        <div className="flex items-center gap-2 min-w-0">
                          <File size={14} className="shrink-0 text-foreground/40" />
                          <span className="truncate font-medium text-foreground/80">{item.filename}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-xs text-foreground/40 min-w-0">
                        {item.size > 0 && <span className="shrink-0">{formatFileSize(item.size)}</span>}
                        <span className="truncate">{item.kind === "image-url" ? item.filename : item.mimeType}</span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col">
                  {items.map((item) => (
                    <button
                      key={item.id}
                      data-att-card={item.id}
                      onClick={(e) => handleItemClick(e, item)}
                      draggable={item.kind === "db"}
                      onDragStart={(e) => onItemDragStart(e, item)}
                      className={`comp-email-attachments-panel__list-item flex items-center gap-3 px-2 py-1.5 rounded-md text-left ${
                        selected.has(item.id)
                          ? "ring-1 ring-selection-border bg-selection"
                          : "hover:bg-foreground/[0.04]"
                      }`}
                    >
                      {item.kind === "image-url" && item.url ? (
                        <img src={resolvedImages.get(item.url) ?? TRANSPARENT_PIXEL} alt="" className="shrink-0 w-5 h-5 object-cover rounded" loading="lazy" draggable={false} />
                      ) : (
                        <File size={13} className="shrink-0 text-foreground/40" />
                      )}
                      <span className="truncate flex-1 text-foreground/80">{item.filename}</span>
                      {item.size > 0 && <span className="text-xs text-foreground/40 shrink-0">{formatFileSize(item.size)}</span>}
                      <Download size={11} className="shrink-0 text-foreground/30" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {/* Lasso selection box */}
      {lasso && (
        <div
          className="fixed z-50 rounded-sm border border-selection-border bg-selection pointer-events-none"
          style={{
            left: Math.min(lasso.startX, lasso.endX),
            top: Math.min(lasso.startY, lasso.endY),
            width: Math.abs(lasso.endX - lasso.startX),
            height: Math.abs(lasso.endY - lasso.startY),
          }}
        />
      )}
    </div>
  );
}

// ── Single Message Code Panel ─────────────────────────────────────

function SingleMessageCodePanel({
  body,
  loading,
}: {
  body: MessageBody | null;
  loading: boolean;
}) {
  const isLight = useAtomValue(isLightModeAtom);
  const codeContent = body?.bodyHtml || body?.bodyText || "";

  if (loading) {
    return (
      <div className="comp-email-code-panel flex-1 flex items-center justify-center min-h-0">
        <LoadingSpinner label="Loading source..." />
      </div>
    );
  }

  if (!codeContent) {
    return (
      <div className="comp-email-code-panel flex-1 flex items-center justify-center min-h-0">
        <p className="opacity-30">No source available</p>
      </div>
    );
  }

  return (
    <div className="comp-email-code-panel flex-1 min-h-0">
      <CodeEditor
        value={codeContent}
        language="html"
        readOnly
        wordWrap="on"
        hideStatusBar
        theme={isLight ? "vs" : "vs-dark"}
      />
    </div>
  );
}

// ── Thread Code Panel ─────────────────────────────────────────────

function ThreadCodePanel({
  messages,
  threadBodies,
}: {
  messages: Message[];
  threadBodies: Record<number, MessageBody | null>;
}) {
  const isLight = useAtomValue(isLightModeAtom);
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(
    messages.length > 0 ? String(messages[0].id) : null
  );

  useEffect(() => {
    if (messages.length > 0 && (selectedMsgId == null || !messages.some((m) => String(m.id) === selectedMsgId))) {
      setSelectedMsgId(String(messages[0].id));
    }
  }, [messages]);

  // Build file tree — append "(not loaded)" suffix for unloaded messages
  const fileTree = useMemo<FileNode[]>(() => {
    return messages.map((msg) => {
      const label = `${senderName(msg.fromName, msg.fromAddress)} — ${formatShortDate(msg.date)}`;
      const bodyState = threadBodies[msg.id];
      // undefined = not loaded, null = loading, object = loaded
      const suffix = bodyState === undefined ? "  (not loaded)" : "";
      return {
        id: String(msg.id),
        name: `${label}${suffix}`,
        type: "file" as const,
      };
    });
  }, [messages, threadBodies]);

  // IDs of messages currently loading (body is null placeholder)
  const fileTreeLoading = useMemo(() => {
    const loading = new Set<string>();
    for (const msg of messages) {
      if (msg.id in threadBodies && threadBodies[msg.id] === null) {
        loading.add(String(msg.id));
      }
    }
    return loading;
  }, [messages, threadBodies]);

  const handleFileSelect = useCallback((_ids: string[], node: FileNode) => {
    setSelectedMsgId(node.id);
  }, []);

  const numId = selectedMsgId != null ? Number(selectedMsgId) : null;
  // Determine body state: undefined = not loaded, null = loading, object = loaded
  const bodyState = numId != null ? threadBodies[numId] : undefined;
  const isLoading = numId != null && numId in threadBodies && threadBodies[numId] === null;
  const isNotLoaded = numId != null && !(numId in threadBodies);
  const codeContent = bodyState?.bodyHtml || bodyState?.bodyText || "";
  const selectedMsg = numId != null ? messages.find((m) => m.id === numId) : null;

  // Placeholder content for not-loaded or loading states
  const contentOverride = isLoading ? (
    <div className="comp-email-code-panel__placeholder flex items-center justify-center h-full opacity-70">
      <LoadingSpinner />
      <span className="ml-2">Loading source…</span>
    </div>
  ) : isNotLoaded ? (
    <div className="comp-email-code-panel__placeholder flex items-center justify-center h-full opacity-70">
      <span>Not loaded — expand this message in the Body tab to load its source</span>
    </div>
  ) : !codeContent ? (
    <div className="comp-email-code-panel__placeholder flex items-center justify-center h-full opacity-70">
      <span>No source available</span>
    </div>
  ) : undefined;

  return (
    <div className="comp-email-code-panel flex-1 min-h-0">
      <CodeEditor
        value={contentOverride ? "" : codeContent}
        language="html"
        readOnly
        wordWrap="on"
        hideStatusBar
        theme={isLight ? "vs" : "vs-dark"}
        fileTree={fileTree}
        fileTreeLoading={fileTreeLoading}
        selectedFile={selectedMsgId ? [selectedMsgId] : []}
        onFileSelect={handleFileSelect}
        filePath={selectedMsg ? senderName(selectedMsg.fromName, selectedMsg.fromAddress) : undefined}
        contentOverride={contentOverride}
      />
    </div>
  );
}

function CalendarBodyIframe({ srcdoc }: { srcdoc: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const { height, measured } = useIframeAutoHeight(iframeRef, srcdoc);
  useIframeLinkOpener(iframeRef, srcdoc);
  const linkRects = useIframeLinkOverlays(iframeRef, srcdoc);

  return (
    <div className="relative">
      <iframe
        key={srcdoc.length}
        ref={iframeRef}
        className="comp-email-calendar-view__body-frame block w-full border-0 bg-transparent"
        srcDoc={srcdoc}
        sandbox="allow-same-origin"
        scrolling="no"
        title="Email body"
        style={{ height, overflow: "hidden", opacity: measured ? 1 : 0 }}
      />
      <IframeLinkOverlays rects={linkRects} />
    </div>
  );
}

function CalendarMonth({
  year,
  month,
  messagesByDate,
  onMessageClick,
  selectedMsgId,
}: {
  year: number;
  month: number;
  messagesByDate: Map<string, Message[]>;
  onMessageClick: (msgId: number) => void;
  selectedMsgId: number | null;
}) {
  const cells = useMemo(() => {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDow = new Date(year, month, 1).getDay(); // 0 = Sunday
    const result: CalendarCell[] = [];

    // Leading empty cells
    for (let i = 0; i < firstDow; i++) {
      result.push({ day: null, dateKey: null, messages: [] });
    }

    // Day cells
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      result.push({ day: d, dateKey: key, messages: messagesByDate.get(key) || [] });
    }

    // Trailing empty cells to fill last row
    while (result.length % 7 !== 0) {
      result.push({ day: null, dateKey: null, messages: [] });
    }

    return result;
  }, [year, month, messagesByDate]);

  return (
    <div className="comp-email-calendar-view__month mb-4">
      <h3 className="comp-email-calendar-view__month-title text-xs font-semibold text-foreground/70 px-1 mb-2">
        {MONTH_NAMES[month]} {year}
      </h3>
      <div className="comp-email-calendar-view__grid grid grid-cols-7 text-[10px]">
        {/* Day-of-week header */}
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <div key={i} className={`comp-email-calendar-view__dow text-center pb-1 font-medium ${
            i === 0 || i === 6 ? "text-foreground/40" : "text-foreground/30"
          }`}>
            {d}
          </div>
        ))}
        {/* Day cells */}
        {cells.map((cell, i) => {
          const isWeekend = i % 7 === 0 || i % 7 === 6;
          return (
          <div key={i} className={`comp-email-calendar-view__cell min-h-[48px] border-t border-border/20 p-0.5 ${
            isWeekend ? "bg-foreground/[0.03]" : ""
          }`}>
            {cell.day != null && (
              <>
                <div
                  className={`comp-email-calendar-view__day-num text-[10px] leading-none mb-0.5 ${
                    cell.messages.length > 0 ? "text-foreground font-medium" : "text-foreground/25"
                  }`}
                >
                  {cell.day}
                </div>
                {cell.messages.map((msg) => (
                  <button
                    key={msg.id}
                    onClick={() => onMessageClick(msg.id)}
                    className={`comp-email-calendar-view__item w-full text-left truncate text-[9px] leading-[14px] px-0.5 rounded ${
                      msg.id === selectedMsgId ? "bg-primary/15 text-foreground" : "hover:bg-foreground/5"
                    }`}
                  >
                    <span
                      className="inline-block w-1.5 h-1.5 rounded-full mr-0.5 align-middle"
                      style={getAvatarStyle(msg.fromAddress)}
                    />
                    <span className={!msg.isSeen ? "font-semibold" : "text-foreground/60"}>
                      {senderName(msg.fromName, msg.fromAddress)}
                    </span>
                  </button>
                ))}
              </>
            )}
          </div>
          );
        })}
      </div>
    </div>
  );
}
