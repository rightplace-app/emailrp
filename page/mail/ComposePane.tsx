import { useState, useEffect } from "react";
import { invoke } from "./lib/host";
import { Send, Save, Paperclip, X } from "lucide-react";
import { useAtom, useAtomValue } from "jotai";
import { useEmailStore } from "./stores/emailStore";
import TipTapEditor from "../settings/TipTapEditor";
import ContactAutocomplete from "./components/ContactAutocomplete";
import {
  composeModeAtom,
  composeOpenAtom,
  composeReplyToIdAtom,
  composeToAtom,
  selectedAccountIdAtom,
} from "./stores/emailAtoms";

interface SignatureRow {
  id: number;
  name: string;
  bodyHtml: string;
  createdAt: string;
  updatedAt: string;
}

interface AccountSignatureRow {
  accountId: number;
  signatureId: number;
}

interface DraftAttachmentInfo {
  id: number;
  filename: string | null;
  size: number;
  mimeType: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function senderName(name: string | null, address: string | null): string {
  if (name) return name;
  return address || "Unknown";
}

function formatFileSize(bytes: number): string {
  if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  if (bytes > 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

// Compose inside the Email Applet page (formerly Core's separate compose
// window). It always sends from the Applet's one account.
export default function ComposePane() {
  const [open, setOpen] = useAtom(composeOpenAtom);
  if (!open) return null;
  return <ComposePaneBody onClose={() => setOpen(false)} />;
}

function ComposePaneBody({ onClose }: { onClose: () => void }) {
  const accountId = useAtomValue(selectedAccountIdAtom) ?? 0;
  const mode = useAtomValue(composeModeAtom);
  const replyToId = useAtomValue(composeReplyToIdAtom);
  const accounts = useEmailStore((s) => s.accounts);
  const loadAccounts = useEmailStore((s) => s.loadAccounts);
  const sendEmail = useEmailStore((s) => s.sendEmail);
  const saveDraft = useEmailStore((s) => s.saveDraft);
  const getMessage = useEmailStore((s) => s.getMessage);
  const getMessageBody = useEmailStore((s) => s.getMessageBody);

  const fromAccountId = accountId;
  const initialTo = useAtomValue(composeToAtom);
  const [toAddresses, setToAddresses] = useState<string[]>(initialTo);
  const [ccAddresses, setCcAddresses] = useState<string[]>([]);
  const [bccAddresses, setBccAddresses] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [sending, setSending] = useState(false);
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [attachments, setAttachments] = useState<DraftAttachmentInfo[]>([]);

  // Load accounts for the From selector
  useEffect(() => {
    loadAccounts().catch(() => {});
  }, []);

  // Pre-fill for reply/forward + auto-append signature
  useEffect(() => {
    async function fetchSignatureBlock(): Promise<string> {
      if (!fromAccountId) return "";
      try {
        const [sigs, assigns] = await Promise.all([
          invoke<SignatureRow[]>("email_list_signatures"),
          invoke<AccountSignatureRow[]>("email_get_account_signatures"),
        ]);
        const assignment = assigns.find((a) => a.accountId === fromAccountId);
        if (assignment) {
          const sig = sigs.find((s) => s.id === assignment.signatureId);
          if (sig?.bodyHtml) {
            return `<br><div class="rp-signature" style="color: #888; font-size: 0.9em;">--<br>${sig.bodyHtml}</div>`;
          }
        }
      } catch {
        // No signatures available
      }
      return "";
    }

    if (!replyToId || mode === "new") {
      // New message — just add signature
      fetchSignatureBlock().then((sigBlock) => {
        if (sigBlock) {
          setBodyHtml(`<p></p>${sigBlock}`);
        }
      });
      return;
    }

    getMessage(replyToId).then(async (msg) => {
      if (!msg) return;

      const msgBody = await getMessageBody(replyToId);
      const quoteText = msgBody?.bodyText || msg.snippet || "";
      const originalHtml = msgBody?.bodyHtml || null;
      const sigBlock = await fetchSignatureBlock();

      if (mode === "reply" || mode === "replyAll") {
        setToAddresses(msg.fromAddress ? [msg.fromAddress] : []);
        setSubject(
          msg.subject?.startsWith("Re:") ? msg.subject : `Re: ${msg.subject || ""}`
        );
        const quoteHtml = `<p>On ${escapeHtml(msg.date || "")}, ${escapeHtml(senderName(msg.fromName, msg.fromAddress))} wrote:</p><blockquote>${originalHtml || `<pre>${escapeHtml(quoteText)}</pre>`}</blockquote>`;
        setBodyHtml(`<p></p>${sigBlock}${quoteHtml}`);
        if (mode === "replyAll") {
          // Collect all To + Cc addresses, minus the user's own email
          const ownEmail = useEmailStore.getState().accounts
            .find((a) => a.id === fromAccountId)?.email?.toLowerCase() || "";
          const parseList = (raw: string | null): string[] => {
            if (!raw) return [];
            try {
              const arr = JSON.parse(raw);
              return Array.isArray(arr) ? arr : [raw];
            } catch {
              return raw.split(",").map((s) => s.trim()).filter(Boolean);
            }
          };
          const allCc = [
            ...parseList(msg.toAddresses),
            ...parseList(msg.ccAddresses),
          ].filter((addr) => addr.toLowerCase() !== ownEmail);
          if (allCc.length > 0) {
            setCcAddresses(allCc);
            setShowCcBcc(true);
          }
        }
      } else if (mode === "forward") {
        setToAddresses([]);
        setSubject(
          msg.subject?.startsWith("Fwd:") ? msg.subject : `Fwd: ${msg.subject || ""}`
        );
        const fwdHtml = `<p>--- Forwarded message ---</p><p>From: ${escapeHtml(msg.fromName || "")} &lt;${escapeHtml(msg.fromAddress || "")}&gt;<br>Date: ${escapeHtml(msg.date || "")}<br>Subject: ${escapeHtml(msg.subject || "")}</p><br>${originalHtml || `<pre>${escapeHtml(quoteText)}</pre>`}`;
        setBodyHtml(`<p></p>${sigBlock}${fwdHtml}`);
      }
    });
  }, []);

  function handleEditorChange(html: string, text: string) {
    setBodyHtml(html);
    setBodyText(text);
  }

  async function handleAddAttachment() {
    try {
      // Core shows the file picker and attaches what the user picks.
      const added = await invoke<DraftAttachmentInfo[]>("email_add_draft_attachment", { draftId: null });
      if (added.length > 0) setAttachments((prev) => [...prev, ...added]);
    } catch (err) {
      console.error("Failed to add attachment:", err);
    }
  }

  async function handleRemoveAttachment(id: number) {
    try {
      await invoke("email_remove_draft_attachment", { attachmentId: id });
      setAttachments((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      console.error("Failed to remove attachment:", err);
    }
  }

  async function handleSend() {
    if (!fromAccountId || toAddresses.length === 0) return;
    setSending(true);
    try {
      await sendEmail({
        accountId: fromAccountId,
        to: toAddresses,
        cc: ccAddresses.length > 0 ? ccAddresses : undefined,
        bcc: bccAddresses.length > 0 ? bccAddresses : undefined,
        subject,
        bodyText,
        bodyHtml,
        inReplyTo: replyToId ?? undefined,
        attachmentIds: attachments.length > 0 ? attachments.map((a) => a.id) : undefined,
      });
      onClose();
    } catch (err) {
      console.error("Failed to send:", err);
    } finally {
      setSending(false);
    }
  }

  async function handleSaveDraft() {
    if (!fromAccountId) return;
    try {
      await saveDraft({
        accountId: fromAccountId,
        identityId: null,
        to: toAddresses.length > 0 ? toAddresses : null,
        cc: ccAddresses.length > 0 ? ccAddresses : null,
        bcc: bccAddresses.length > 0 ? bccAddresses : null,
        subject: subject || null,
        bodyText: bodyText || null,
        bodyHtml: bodyHtml || null,
        inReplyToMessageId: replyToId,
        isReply: mode === "reply" || mode === "replyAll",
        isForward: mode === "forward",
        draftId: null,
        attachmentIds: attachments.map((attachment) => attachment.id),
      });
      onClose();
    } catch (err) {
      console.error("Failed to save draft:", err);
    }
  }

  function handleDiscard() {
    onClose();
  }

  const title =
    mode === "replyAll"
      ? "Reply All"
      : mode === "reply"
        ? "Reply"
        : mode === "forward"
          ? "Forward"
          : "New Message";

  return (
    <div className="comp-compose-window absolute inset-0 z-50 flex flex-col bg-background text-foreground overflow-hidden">
      {/* Title bar */}
      <div
        className="comp-compose-window__titlebar shrink-0 flex items-center justify-between px-3 bg-background border-b-[0.5px] border-border"
        style={{ height: "var(--toolbar-height)" }}
      >
        <span className="comp-compose-window__title font-medium tracking-tight opacity-70">{title}</span>
        <button
          type="button"
          onClick={handleDiscard}
          className="comp-compose-window__close flex items-center justify-center w-6 h-6 rounded hover:bg-foreground/10"
          title="Close"
        >
          <X size={14} />
        </button>
      </div>

      {/* Fields */}
      <div className="comp-compose-window__fields shrink-0 border-b-[0.5px] border-border">
        <div className="comp-compose-window__field flex items-center gap-2 px-4 py-1.5 border-b-[0.5px] border-border/50">
          <span className="comp-compose-window__field-label w-8 shrink-0 opacity-50">To</span>
          <ContactAutocomplete
            accountId={fromAccountId}
            value={toAddresses}
            onChange={setToAddresses}
            placeholder="recipient@example.com"
            autoFocus
          />
          {!showCcBcc && (
            <button
              onClick={() => setShowCcBcc(true)}
              className="comp-compose-window__ccbcc-toggle shrink-0 opacity-50 hover:opacity-100"
            >
              Cc/Bcc
            </button>
          )}
        </div>
        <div className="comp-compose-window__field flex items-center gap-2 px-4 py-1.5 border-b-[0.5px] border-border/50">
          <span className="comp-compose-window__field-label w-8 shrink-0 opacity-50">From</span>
          <div className="comp-compose-window__from-select min-w-0">
            {(() => {
              const a = accounts.find((x) => x.id === fromAccountId);
              return (
                <span className="comp-compose-window__from-address truncate">
                  {a ? (a.displayName ? `${a.displayName} <${a.email}>` : a.email) : ""}
                </span>
              );
            })()}
          </div>
        </div>

        {showCcBcc && (
          <>
            <div className="comp-compose-window__field flex items-center gap-2 px-4 py-1.5 border-b-[0.5px] border-border/50">
              <span className="comp-compose-window__field-label w-8 shrink-0 opacity-50">Cc</span>
              <ContactAutocomplete
                accountId={fromAccountId}
                value={ccAddresses}
                onChange={setCcAddresses}
              />
            </div>
            <div className="comp-compose-window__field flex items-center gap-2 px-4 py-1.5 border-b-[0.5px] border-border/50">
              <span className="comp-compose-window__field-label w-8 shrink-0 opacity-50">Bcc</span>
              <ContactAutocomplete
                accountId={fromAccountId}
                value={bccAddresses}
                onChange={setBccAddresses}
              />
            </div>
          </>
        )}

        <div className="comp-compose-window__field flex items-center gap-2 px-4 py-1.5">
          <span className="comp-compose-window__field-label w-8 shrink-0 opacity-50">Sub</span>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            className="comp-compose-window__field-input flex-1 bg-transparent outline-none placeholder:opacity-30"
          />
        </div>
      </div>

      {/* Body */}
      <div className="comp-compose-window__body flex-1 min-h-0 overflow-hidden">
        <TipTapEditor
          content={bodyHtml}
          placeholder="Write your message..."
          onChange={handleEditorChange}
          className="h-full"
        />
      </div>

      {/* Attachments */}
      {attachments.length > 0 && (
        <div className="comp-compose-window__attachments shrink-0 px-4 py-2 border-t-[0.5px] border-border">
          <div className="comp-compose-window__attachment-list flex flex-wrap gap-1.5">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="comp-compose-window__attachment-item flex items-center gap-1.5 px-2 py-1 rounded-md bg-foreground/[0.06] text-xs"
              >
                <Paperclip size={10} className="opacity-50 shrink-0" />
                <span className="comp-compose-window__attachment-name truncate max-w-[160px]">
                  {att.filename || "attachment"}
                </span>
                <span className="comp-compose-window__attachment-size text-foreground/40 tabular-nums">
                  {formatFileSize(att.size)}
                </span>
                <button
                  onClick={() => handleRemoveAttachment(att.id)}
                  className="comp-compose-window__attachment-remove flex items-center justify-center w-4 h-4 rounded hover:bg-foreground/10"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="comp-compose-window__footer shrink-0 flex items-center gap-2 px-4 py-2.5 border-t-[0.5px] border-border">
        <button
          onClick={handleSend}
          disabled={sending || toAddresses.length === 0}
          className="comp-compose-window__send flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-foreground font-medium hover:opacity-90 disabled:opacity-40"
        >
          <Send size={12} />
          {sending ? "Sending..." : "Send"}
        </button>
        <button
          onClick={handleSaveDraft}
          className="comp-compose-window__draft flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-foreground/[0.06] hover:bg-foreground/10"
        >
          <Save size={12} />
          Save Draft
        </button>
        <button
          onClick={handleAddAttachment}
          className="comp-compose-window__attach flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-foreground/[0.06] hover:bg-foreground/10"
        >
          <Paperclip size={12} />
          Attach
        </button>
        <div className="flex-1" />
        <button
          onClick={handleDiscard}
          className="comp-compose-window__discard px-2 py-1 opacity-50 hover:opacity-100"
        >
          Discard
        </button>
      </div>
    </div>
  );
}
