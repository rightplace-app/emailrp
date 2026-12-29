/**
 * The mail an address names, such as `/tab/resource/<id>?mail=42&account=1&mailbox=7`:
 * a row of RightPlace's search leads there (`backend/src/answer.rs` writes the route).
 * The ids are local rows, so the address is made and used on the same computer.
 */
export interface LinkedMail {
  messageId: number;
  /** Where the mail is; null when the address does not name both. */
  place: { accountId: number; mailboxId: number } | null;
}

export function linkedMail(tabPath: string | undefined): LinkedMail | null {
  const at = tabPath?.indexOf("?") ?? -1;
  if (at < 0) return null;
  const params = new URLSearchParams(tabPath!.slice(at + 1).split("#", 1)[0]);
  const id = (name: string): number | null => {
    const value = params.get(name) ?? "";
    if (!/^[1-9][0-9]{0,15}$/.test(value)) return null;
    const number = Number(value);
    return Number.isSafeInteger(number) ? number : null;
  };
  const messageId = id("mail");
  if (messageId == null) return null;
  const accountId = id("account");
  const mailboxId = id("mailbox");
  return { messageId, place: accountId != null && mailboxId != null ? { accountId, mailboxId } : null };
}
