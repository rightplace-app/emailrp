// Mail sync state of this Email Applet's accounts (owner, 2026-12-16): one poll
// of each account's sync status, shared by the global footer
// (`ctx.sdk.workspaces.setFooter`), the sidebar's Errors item and the errors
// view. The footer shows one item per account (syncing with a percentage, a
// failure, or when mail was last synced) in the default colour; the details of
// a failure are in the Errors view. Core's own sync state stays at the footer's
// left end.
import { useEffect, useMemo } from "react";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { emailErrorsActiveAtom, emailErrorsFocusAtom, emailOverviewActiveAtom } from "../stores/emailAtoms";
import type { FooterItem } from "@rightplace/applet-sdk/v2";
import { emailCtx, invoke } from "../lib/host";
import { connectErrorMessage } from "../lib/connectErrors";
import type { Account } from "../stores/emailStore";
import { useEmailStore } from "../stores/emailStore";

export interface SyncStatus {
  pending: number;
  running: number;
  completed: number;
  total: number;
  runningMailbox: string | null;
  lastError: string | null;
  lastErrorAt?: string | null;
  lastSyncedAt: string | null;
  health?: { lastError: string | null; lastErrorAt?: string | null; lastSuccessAt: string | null } | null;
}

/** Latest sync status per account id, written by `useEmailSyncState`. */
export const accountSyncStatusAtom = atom<Record<number, SyncStatus | null>>({});

export interface AccountError {
  accountId: number;
  email: string;
  /** One plain sentence for the user. */
  message: string;
  /** The text the server or Core returned. */
  detail: string;
  kind: "signIn" | "sync";
  at: string | null;
}

const POLL_MS = 5000;

/** Footer item id of an account's error: `error:<accountId>`. */
export const FOOTER_ERROR_PREFIX = "error:";

type FooterActionApi = { onFooterAction?: (cb: (action: { id: string }) => void) => (() => void) | void };

function sinceText(at: string | null | undefined): string | null {
  if (!at) return null;
  // Core writes UTC as "YYYY-MM-DD HH:MM:SS".
  const t = Date.parse(at.includes("T") ? at : `${at.replace(" ", "T")}Z`);
  if (!Number.isFinite(t)) return null;
  const minutes = Math.floor((Date.now() - t) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** The current error of each account, if any (pure; exported for tests). */
export function accountErrors(
  accounts: Account[],
  statuses: Record<number, SyncStatus | null>,
  fetchErrors: Record<number, string>,
): AccountError[] {
  const out: AccountError[] = [];
  for (const account of accounts) {
    const status = statuses[account.id] ?? null;
    if (account.authStatus === "expired") {
      out.push({
        accountId: account.id,
        email: account.email,
        kind: "signIn",
        message: "The sign-in expired. Reconnect to resume syncing.",
        detail: "authStatus: expired",
        at: null,
      });
      continue;
    }
    const detail = fetchErrors[account.id] || status?.lastError || status?.health?.lastError || null;
    if (detail) {
      out.push({
        accountId: account.id,
        email: account.email,
        kind: "sync",
        message: connectErrorMessage(detail),
        detail,
        at: status?.lastErrorAt ?? status?.health?.lastErrorAt ?? null,
      });
    }
  }
  return out;
}

/** The footer item for one account (pure; exported for tests). */
export function footerItemFor(
  account: Account,
  status: SyncStatus | null,
  error: AccountError | undefined,
  several: boolean,
): FooterItem {
  const who = several ? `${account.email.split("@")[0]}: ` : "";
  if (error) {
    // `id` makes the item clickable on hosts that send footer actions; it opens
    // this account's error in the Errors view.
    return {
      id: `${FOOTER_ERROR_PREFIX}${account.id}`,
      text: `${who}${error.kind === "signIn" ? "Sign-in expired" : "Mail sync failed"}`,
      title: `${account.email}: ${error.message} Click to see the error.`,
    } as FooterItem;
  }
  if (status && status.pending + status.running > 0) {
    const percent = status.total > 0 ? Math.round((status.completed / status.total) * 100) : 0;
    return {
      text: `${who}Syncing mail ${percent}%`,
      title: `${account.email}: ${status.runningMailbox ? `syncing ${status.runningMailbox}, ` : ""}${status.completed} of ${status.total} mailboxes`,
    };
  }
  const since = sinceText(status?.lastSyncedAt ?? status?.health?.lastSuccessAt);
  if (since) {
    return { text: `${who}Mail synced ${since}`, tone: "muted", title: `${account.email}: mail synced ${since}` };
  }
  return { text: `${who}Mail not synced yet`, tone: "muted", title: `${account.email}: no mail synced yet` };
}

/** The accounts' current errors, from the shared poll and the store. */
export function useAccountErrors(accounts: Account[]): AccountError[] {
  const statuses = useAtomValue(accountSyncStatusAtom);
  const fetchErrors = useEmailStore((s) => s.syncErrors);
  return useMemo(() => accountErrors(accounts, statuses, fetchErrors), [accounts, statuses, fetchErrors]);
}

/** Poll the accounts' sync status and publish the footer while the page is mounted. */
export function useEmailSyncState(accounts: Account[]): void {
  const setStatuses = useSetAtom(accountSyncStatusAtom);
  const statuses = useAtomValue(accountSyncStatusAtom);
  const errors = useAccountErrors(accounts);
  const ids = accounts.map((a) => a.id).join(",");

  useEffect(() => {
    let stopped = false;
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      const next: Record<number, SyncStatus | null> = {};
      for (const a of accounts) {
        next[a.id] = await invoke<SyncStatus>("email_sync_status", { accountId: a.id }).catch(() => null);
      }
      if (!stopped) setStatuses(next);
    };
    void poll();
    const timer = window.setInterval(() => void poll(), POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const items = useMemo(
    () => accounts.slice(0, 6).map((a) => footerItemFor(
      a,
      statuses[a.id] ?? null,
      errors.find((e) => e.accountId === a.id),
      accounts.length > 1,
    )),
    [accounts, statuses, errors],
  );
  const key = JSON.stringify(items);

  useEffect(() => {
    let workspaces: ReturnType<typeof emailCtx>["sdk"]["workspaces"] | undefined;
    try {
      workspaces = emailCtx().sdk.workspaces;
    } catch {
      return;
    }
    void Promise.resolve(workspaces?.setFooter?.({ items })).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => () => {
    try {
      void Promise.resolve(emailCtx().sdk.workspaces?.setFooter?.(null)).catch(() => {});
    } catch {
      /* not mounted */
    }
  }, []);

  // A click on an error item opens the Errors view at that account's error.
  const setErrorsActive = useSetAtom(emailErrorsActiveAtom);
  const setOverviewActive = useSetAtom(emailOverviewActiveAtom);
  const setFocus = useSetAtom(emailErrorsFocusAtom);
  useEffect(() => {
    let api: FooterActionApi | undefined;
    try {
      api = emailCtx().sdk.workspaces as FooterActionApi | undefined;
    } catch {
      return;
    }
    if (typeof api?.onFooterAction !== "function") return;
    const off = api.onFooterAction((action) => {
      if (!action?.id?.startsWith(FOOTER_ERROR_PREFIX)) return;
      const accountId = Number(action.id.slice(FOOTER_ERROR_PREFIX.length));
      if (!Number.isFinite(accountId)) return;
      setOverviewActive(false);
      setErrorsActive(true);
      setFocus({ accountId, at: Date.now() });
    });
    return typeof off === "function" ? off : undefined;
  }, [setErrorsActive, setOverviewActive, setFocus]);
}
