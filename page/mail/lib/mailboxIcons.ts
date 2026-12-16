import {
  Inbox,
  Send,
  FileEdit,
  Trash2,
  ShieldAlert,
  Archive,
  Star,
  Mail,
  Folder,
  type LucideIcon,
} from "lucide-react";

/** Map a mailbox role (IMAP special-use) or name to a Lucide icon. */
export function getMailboxIcon(role: string | null, name: string): LucideIcon {
  // Check role first (RFC 6154 special-use flags)
  if (role) {
    const r = role.toLowerCase();
    if (r === "inbox") return Inbox;
    if (r === "sent" || r === "\\sent") return Send;
    if (r === "drafts" || r === "\\drafts") return FileEdit;
    if (r === "trash" || r === "\\trash") return Trash2;
    if (r === "junk" || r === "spam" || r === "\\junk") return ShieldAlert;
    if (r === "archive" || r === "\\archive" || r === "all" || r === "\\all")
      return Archive;
    if (r === "flagged" || r === "starred" || r === "\\flagged") return Star;
  }

  // Fall back to name-based matching
  const n = name.toLowerCase();
  if (n === "inbox") return Inbox;
  if (n === "sent" || n.includes("sent")) return Send;
  if (n === "drafts" || n.includes("draft")) return FileEdit;
  if (n === "trash" || n.includes("trash") || n.includes("deleted"))
    return Trash2;
  if (n === "spam" || n === "junk" || n.includes("spam") || n.includes("junk"))
    return ShieldAlert;
  if (n === "archive" || n.includes("archive") || n === "all mail")
    return Archive;
  if (n === "starred" || n === "flagged" || n.includes("star"))
    return Star;

  return Folder;
}

/** Get a display-friendly name for a mailbox, simplifying IMAP paths. */
export function getMailboxDisplayName(name: string, path: string): string {
  const raw = name || path;
  // Strip common IMAP namespace prefixes (e.g. "[Gmail]/Sent Mail" → "Sent Mail")
  const stripped = raw.replace(/^\[Gmail\]\//i, "").replace(/^\[Google Mail\]\//i, "");
  const base = stripped || path.split("/").pop() || path;
  // Gmail has no "Archive" folder: archiving removes the \Inbox label and the
  // message lives on in "All Mail". Present All Mail as "Archive" — that's
  // where archived mail lands and the name users actually look for.
  if (base.trim().toLowerCase() === "all mail") return "Archive";
  return base;
}

/** Default icon for when no mailbox is selected */
export const DefaultMailboxIcon = Mail;

const ICON_NAMES = new Map<LucideIcon, string>([
  [Inbox, "Inbox"],
  [Send, "Send"],
  [FileEdit, "FileEdit"],
  [Trash2, "Trash2"],
  [ShieldAlert, "ShieldAlert"],
  [Archive, "Archive"],
  [Star, "Star"],
  [Mail, "Mail"],
  [Folder, "Folder"],
]);

/** The Lucide export name of a mailbox's icon, for the host sidebar model. */
export function getMailboxIconName(role: string | null, name: string): string {
  return ICON_NAMES.get(getMailboxIcon(role, name)) ?? "Folder";
}
