// The email's own HTML, drawn in a shadow root of the Email page (owner,
// 2026-12-12: HTML first, as the message was written).
//
// The Email page runs in the isolation frame: a sandbox without
// allow-same-origin whose policy refuses inline script and network access.
// A nested frame there cannot be read (no height, WebKit "Sandbox access
// violation"), and SafeIframe's allow-list reader keeps too little of an
// email's layout. So the message is parsed inertly (DOMParser), stripped of
// everything active, and placed in a shadow root, where its <style> rules
// apply to it alone and it takes its natural height:
// - removed: script, base, meta, link, frames, objects, media, templates,
//   every on* attribute, javascript:/vbscript:/data: addresses, link targets;
//   forms become plain blocks and their controls are disabled;
// - `contain: content` keeps fixed or absolute positioning inside the body;
// - remote images are swapped for the host's remote-media copies (a blank
//   pixel until then); nothing else leaves the device;
// - link clicks are caught here and opened through the caller.
import { useEffect, useMemo, useRef, useState } from "react";
import { emailBodyThemePalette } from "./lib/emailBodyTheme";

const REMOVED = [
  "script", "noscript", "base", "meta", "link", "iframe", "frame", "frameset", "object", "embed",
  "applet", "template", "title", "audio", "video", "source", "track", "portal", "dialog",
].join(",");
const CONTROLS = "input,button,select,textarea";
const URL_ATTRIBUTES = ["href", "src", "action", "formaction", "background", "poster", "xlink:href"];
const UNSAFE_URL = /^\s*(javascript|vbscript|data)\s*:/i;
const REMOTE = /^https?:\/\//i;
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/gi;
/** 1x1 transparent GIF: a remote image before its local copy exists. */
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

interface Prepared {
  styles: string[];
  body: string;
  remote: string[];
}

/** Inert parse and strip of an email body; collects its remote image addresses. */
export function prepareEmailHtml(html: string): Prepared {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll(REMOVED).forEach((el) => el.remove());
  doc.querySelectorAll("form").forEach((form) => {
    const block = doc.createElement("div");
    block.append(...Array.from(form.childNodes));
    form.replaceWith(block);
  });
  doc.querySelectorAll(CONTROLS).forEach((el) => el.setAttribute("disabled", ""));

  const remote = new Set<string>();
  const collectCss = (css: string) => {
    CSS_URL.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = CSS_URL.exec(css)) !== null) {
      const url = (m[1] ?? m[2] ?? m[3] ?? "").trim();
      if (REMOTE.test(url)) remote.add(url);
    }
  };

  doc.querySelectorAll("*").forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "target" || name === "srcset" || name === "ping") {
        el.removeAttribute(attr.name);
      } else if (URL_ATTRIBUTES.includes(name) && UNSAFE_URL.test(attr.value)) {
        el.removeAttribute(attr.name);
      }
    }
    const src = el.tagName === "IMG" ? el.getAttribute("src") : null;
    if (src && REMOTE.test(src.trim())) remote.add(src.trim());
    const background = el.getAttribute("background");
    if (background && REMOTE.test(background.trim())) remote.add(background.trim());
    const style = el.getAttribute("style");
    if (style) collectCss(style);
  });

  const styles = Array.from(doc.querySelectorAll("style")).map((s) => {
    const css = s.textContent ?? "";
    s.remove();
    collectCss(css);
    // @import would reach the network; the frame refuses it anyway.
    return css.replace(/@import[^;]*;/gi, "");
  });
  return { styles, body: doc.body?.innerHTML ?? "", remote: Array.from(remote) };
}

function swapCss(css: string, local: (url: string) => string): string {
  return css.replace(CSS_URL, (whole, a, b, c) => {
    const url = (a ?? b ?? c ?? "").trim();
    return REMOTE.test(url) ? `url("${local(url)}")` : whole;
  });
}

/** Write `prepared` into `root`, with remote images replaced through `local`. */
function draw(root: ShadowRoot, prepared: Prepared, baseCss: string, local: (url: string) => string) {
  root.innerHTML = "";
  const base = document.createElement("style");
  base.textContent = baseCss;
  root.append(base);
  for (const css of prepared.styles) {
    const el = document.createElement("style");
    el.textContent = swapCss(css, local);
    root.append(el);
  }
  // Built in an inert template, so nothing loads before the swap below.
  const template = document.createElement("template");
  template.innerHTML = prepared.body;
  const main = document.createElement("div");
  main.className = "email-root";
  const inert = template.content;
  inert.querySelectorAll("img[src]").forEach((img) => {
    const src = (img.getAttribute("src") ?? "").trim();
    if (REMOTE.test(src)) img.setAttribute("src", local(src));
  });
  inert.querySelectorAll("[background]").forEach((el) => {
    const bg = (el.getAttribute("background") ?? "").trim();
    if (REMOTE.test(bg)) el.setAttribute("background", local(bg));
  });
  inert.querySelectorAll("[style]").forEach((el) => {
    el.setAttribute("style", swapCss(el.getAttribute("style") ?? "", local));
  });
  main.append(inert);
  root.append(main);
}

export default function EmailHtmlBody({
  html,
  isDark,
  title,
  className,
  resolveImage,
  onOpenLink,
}: {
  html: string;
  isDark: boolean;
  title: string;
  className?: string;
  resolveImage: (url: string, signal: AbortSignal) => Promise<string | null>;
  onOpenLink: (url: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const prepared = useMemo(() => prepareEmailHtml(html), [html]);
  const [images, setImages] = useState<Map<string, string>>(() => new Map());
  const openLink = useRef(onOpenLink);
  openLink.current = onOpenLink;

  const baseCss = useMemo(() => {
    const { foreground, background, mutedForeground, border, link } = emailBodyThemePalette(isDark);
    return `
:host { display: block; contain: content; }
.email-root {
  font-family: system-ui, -apple-system, sans-serif; font-size: 14px; line-height: 1.6;
  color: ${foreground}; background: ${background}; padding: 20px 24px;
  overflow-wrap: break-word; word-wrap: break-word; overflow-x: auto;
}
.email-root a { color: ${link}; cursor: pointer; }
.email-root img { max-width: 100%; }
.email-root blockquote { border-left: 3px solid ${border}; padding-left: 14px; margin-left: 0; color: ${mutedForeground}; }
.email-root table { max-width: 100%; }
.email-root pre { white-space: pre-wrap; word-wrap: break-word; }`;
  }, [isDark]);

  // Local copies of the remote images, through the host's remote-media cache.
  useEffect(() => {
    setImages(new Map());
    if (prepared.remote.length === 0) return;
    const abort = new AbortController();
    void Promise.all(
      prepared.remote.map(async (url) => [url, await resolveImage(url, abort.signal).catch(() => null)] as const),
    ).then((pairs) => {
      if (abort.signal.aborted) return;
      setImages(new Map(pairs.filter((p): p is readonly [string, string] => !!p[1])));
    });
    return () => abort.abort();
  }, [prepared, resolveImage]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    draw(root, prepared, baseCss, (url) => images.get(url) ?? PIXEL);
  }, [prepared, baseCss, images]);

  // Links open outside; nothing in the body navigates the page.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    const onClick = (e: Event) => {
      const anchor = e.composedPath().find(
        (n): n is HTMLAnchorElement | HTMLAreaElement => n instanceof HTMLAnchorElement || n instanceof HTMLAreaElement,
      );
      if (!anchor) return;
      const href = (anchor.getAttribute("href") ?? "").trim();
      if (href.startsWith("#")) return;
      e.preventDefault();
      if (/^(https?:|mailto:|tel:)/i.test(href)) openLink.current(href);
    };
    const onSubmit = (e: Event) => e.preventDefault();
    root.addEventListener("click", onClick);
    root.addEventListener("submit", onSubmit);
    return () => {
      root.removeEventListener("click", onClick);
      root.removeEventListener("submit", onSubmit);
    };
  }, []);

  return <div ref={host} className={className} role="document" aria-label={title} />;
}
