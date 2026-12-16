// Order of the mailboxes of each account, set by dragging them in the sidebar
// (owner, 2026-12-16). Kept on this device (Applet state, `uiStore`) by the
// account's address and the mailbox path, because mailbox ids are local to
// mail.db. A mailbox the stored order does not name keeps its place after the
// named ones, in the server's order.
import { atom } from "jotai";
import { uiStore } from "../../settings/desktopPreferences";
import type { Mailbox } from "../stores/emailStore";

const KEY = (email: string) => `rp:email:mailboxOrder:${email.trim().toLowerCase()}`;

/** Bumped on every change so views re-sort. */
export const mailboxOrderVersionAtom = atom(0);

export function readMailboxOrder(email: string): string[] {
  try {
    const raw = uiStore.get("app_prefs", KEY(email));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === "string") : [];
  } catch {
    return [];
  }
}

export function writeMailboxOrder(email: string, paths: string[]): void {
  uiStore.set("app_prefs", KEY(email), JSON.stringify(paths));
}

/** `list` in the stored order (pure apart from the read). */
export function sortMailboxes(email: string, list: Mailbox[]): Mailbox[] {
  const order = readMailboxOrder(email);
  if (order.length === 0) return list;
  const rank = new Map(order.map((path, i) => [path, i]));
  return list
    .map((mb, i) => ({ mb, i }))
    .sort((a, b) => {
      const ra = rank.get(a.mb.path);
      const rb = rank.get(b.mb.path);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return a.i - b.i;
    })
    .map(({ mb }) => mb);
}

/** Move `ids` before `beforeId` (null = to the end) within `all`. */
export function moveIds<T>(all: T[], ids: T[], beforeId: T | null): T[] {
  const moving = new Set(ids);
  const rest = all.filter((x) => !moving.has(x));
  const at = beforeId === null ? rest.length : rest.indexOf(beforeId);
  if (at < 0) return all;
  return [...rest.slice(0, at), ...ids.filter((x) => all.includes(x)), ...rest.slice(at)];
}
