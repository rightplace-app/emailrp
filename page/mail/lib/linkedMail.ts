/**
 * The mail an address names, such as `/tab/resource/<id>?mail=42`: a row of
 * RightPlace's search leads there (`backend/src/answer.rs` writes the route).
 * The id is the local message row, so the address is made and used on the
 * same computer.
 */
export function linkedMail(tabPath: string | undefined): number | null {
  const at = tabPath?.indexOf("?") ?? -1;
  if (at < 0) return null;
  const value = new URLSearchParams(tabPath!.slice(at + 1).split("#", 1)[0]).get("mail") ?? "";
  if (!/^[1-9][0-9]{0,15}$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}
