// Readable forms of an error text Core returns (owner, 2026-12-16: the errors
// view showed raw Rust debug output). Pure functions.

/** The server's own reply inside a Rust debug string, e.g. the text in
 *  `info: Some("[AUTHENTICATIONFAILED] Invalid credentials (Failure)")`. */
export function serverReply(detail: string): string | null {
  const match = detail.match(/info:\s*Some\(\\?"((?:[^"\\]|\\.)*?)\\?"\)/);
  return match ? match[1].replace(/\\"/g, '"') : null;
}

/** The leading plain part, before any debug structure: `IMAP error: Login failed`. */
export function errorHeadline(detail: string): string {
  const cut = detail.search(/[({]/);
  const head = (cut >= 0 ? detail.slice(0, cut) : detail).trim().replace(/[:\s]+$/, "");
  return head || detail.slice(0, 120);
}

/** Indent a Rust/JSON-like debug string by its brackets, one field per line. */
export function formatDetail(detail: string): string {
  const trimmed = detail.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {
      /* not JSON: indent below */
    }
  }
  let out = "";
  let depth = 0;
  let inString = false;
  const pad = () => "  ".repeat(Math.max(0, depth));
  for (let i = 0; i < detail.length; i++) {
    const c = detail[i];
    if (c === '"' && detail[i - 1] !== "\\") inString = !inString;
    if (inString) {
      out += c;
      continue;
    }
    if (c === "(" || c === "{" || c === "[") {
      depth += 1;
      out += `${c}\n${pad()}`;
      while (detail[i + 1] === " ") i += 1;
    } else if (c === ")" || c === "}" || c === "]") {
      depth -= 1;
      out = out.replace(/\s+$/, "");
      out += `\n${pad()}${c}`;
    } else if (c === ",") {
      out += `,\n${pad()}`;
      while (detail[i + 1] === " ") i += 1;
    } else {
      out += c;
    }
  }
  return out;
}
