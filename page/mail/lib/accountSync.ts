// The account list an Email Applet shares with the person's other computers
// (owner, 2026-12-24). The Applet's synced database carries each address and
// its server settings, never a password or a token: every computer signs in
// for itself.
//
// The backend says what this computer has to do about each row (`state`); this
// file does the two things that need no question (`adopt`, `drop`) and puts
// this computer's own accounts into the list. A row is changed only by an act
// of the person on that computer (connect, edit, remove, keep), never by
// comparing, so two computers do not write over each other.
//
// With the Applet's sync off nothing is written and nothing is adopted: the
// page is as it was before accounts travelled.
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { callEmail } from "./emailMethods";
import { emailCtx } from "./host";
import { addAddress, connectInFlight, removeAddress } from "./accountBinding";

export type SyncedState =
  | "adopt" | "elsewhere" | "connected" | "not_connected" | "gone" | "drop" | "removed_elsewhere";

export interface SyncedAccount {
  address: string;
  displayName: string | null;
  /** The mail store's values: `gmail`, `custom`, … and `password` or `oauth2`. */
  provider: string;
  authMethod: string;
  imapHost: string | null;
  imapPort: number | null;
  imapSecurity: string | null;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpSecurity: string | null;
  username: string | null;
  listed: boolean;
  state: SyncedState;
}

export interface SyncedList {
  syncOn: boolean;
  accounts: SyncedAccount[];
}

export interface SyncResult extends SyncedList {
  /** This Applet's address list was changed by the pass. */
  changed: boolean;
}

const EMPTY: SyncedList = { syncOn: false, accounts: [] };

interface Entry {
  last: SyncedList;
  running: Promise<SyncResult> | null;
  /** A trigger arrived while a pass ran: one more pass follows it. */
  again: boolean;
  published: boolean;
}
const entries = new Map<string, Entry>();

function entryOf(resourceId: string): Entry {
  let entry = entries.get(resourceId);
  if (!entry) {
    entry = { last: EMPTY, running: null, again: false, published: false };
    entries.set(resourceId, entry);
  }
  return entry;
}

/**
 * The shared list. Whether the Applet's sync is on comes with it where the app
 * lets a method ask; otherwise (1.0.0-rc.21) the page asks the app itself. If
 * neither can say, sync counts as off: nothing is written and nothing adopted.
 */
export async function readSyncedList(): Promise<SyncedList> {
  const list = await callEmail<{ syncOn: boolean | null; accounts: SyncedAccount[] }>("listSyncedAccounts");
  if (typeof list.syncOn === "boolean") return { syncOn: list.syncOn, accounts: list.accounts };
  const sync = (emailCtx().sdk as unknown as { resourceSync?: { status?(): Promise<{ enabled?: boolean }> } }).resourceSync;
  const status = await sync?.status?.().catch((err) => {
    console.warn("[@rightplace/email] sync status not read:", err);
    return null;
  });
  return { syncOn: status?.enabled === true, accounts: list.accounts };
}
const readList = readSyncedList;

/**
 * Bring this computer and the shared list together. `publish`: also put this
 * computer's accounts into the list (the first pass of a mount). One pass runs
 * at a time for an Applet; a trigger during a pass is followed by one more.
 */
export function syncAccounts(ctx: AppletCtx, resourceId: string, opts: { publish?: boolean } = {}): Promise<SyncResult> {
  const entry = entryOf(resourceId);
  if (entry.running) {
    entry.again = true;
    return entry.running;
  }
  const run = async (publish: boolean): Promise<SyncResult> => {
    let result = await syncOnce(ctx, resourceId, entry, publish);
    while (entry.again) {
      entry.again = false;
      const next = await syncOnce(ctx, resourceId, entry, false);
      result = { ...next, changed: result.changed || next.changed };
    }
    return result;
  };
  entry.running = run(!!opts.publish).finally(() => {
    entry.running = null;
    entry.again = false;
  });
  return entry.running;
}

async function syncOnce(ctx: AppletCtx, resourceId: string, entry: Entry, publish: boolean): Promise<SyncResult> {
  // A connect creates the account before it is listed: wait for it to end.
  if (connectInFlight()) return { ...entry.last, changed: false };
  let list = await readList();
  let changed = false;
  if (list.syncOn) {
    for (const account of list.accounts) {
      // A revision conflict ends the pass; the next trigger runs it again.
      if (account.state === "adopt") {
        await addAddress(ctx, resourceId, account.address);
        changed = true;
      } else if (account.state === "drop") {
        await removeAddress(ctx, resourceId, account.address);
        changed = true;
      }
    }
    if (changed || publish || !entry.published) {
      await callEmail("publishAccounts");
      entry.published = true;
      list = await readList();
    }
  }
  entry.last = list;
  return { ...list, changed };
}

/** The last list read for an Applet (empty before the first pass). */
export function lastSynced(resourceId: string): SyncedList {
  return entryOf(resourceId).last;
}

/**
 * After the person connected an account here: it is listed again, with the
 * connection settings that just worked. The display name of an existing row is
 * left alone: a connect does not prove it, and a form opened earlier holds an
 * older one.
 */
export async function noteConnected(accountId: number, address: string): Promise<void> {
  if (!(await readList()).syncOn) return;
  await callEmail("setAccountListed", { address, listed: true });
  await callEmail("updateSyncedAccount", { accountId, fields: "connection" });
}

/** After the person saved an edit of an account here. */
export async function noteEdited(accountId: number): Promise<void> {
  if (!(await readList()).syncOn) return;
  await callEmail("updateSyncedAccount", { accountId, fields: "all" });
}

export interface RemovalFacts {
  unsavedDrafts: number;
  /** null: this app cannot count mail that waits to be sent. */
  waitingToSend: number | null;
}

/** What removing an account from this computer loses for good; null when it cannot be read. */
export function removalFacts(accountId: number): Promise<RemovalFacts | null> {
  return callEmail<RemovalFacts>("accountRemovalFacts", { accountId }).catch((err) => {
    console.warn("[@rightplace/email] removal facts not read:", err);
    return null;
  });
}
