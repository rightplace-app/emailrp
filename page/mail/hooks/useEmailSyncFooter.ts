// Mail sync state of this Email Applet's accounts in the global footer
// (`ctx.sdk.workspaces.setFooter`; owner, 2026-12-16). This is the Applet's
// own mail fetching from the mail server, one item per account: fetching with
// a percentage, a sign-in or fetch failure (amber), or when mail was last
// updated. Core's own sync state stays at the footer's left end.
import { useEffect, useMemo, useState } from "react";
import type { FooterItem } from "@rightplace/applet-sdk/v2";
import { emailCtx, invoke } from "../lib/host";
import { connectErrorMessage } from "../lib/connectErrors";
import type { Account } from "../stores/emailStore";
import { useEmailStore } from "../stores/emailStore";

interface SyncStatus {
  pending: number;
  running: number;
  completed: number;
  total: number;
  runningMailbox: string | null;
  lastError: string | null;
  lastSyncedAt: string | null;
  health?: { lastError: string | null; lastSuccessAt: string | null } | null;
}

const POLL_MS = 5000;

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

/** The footer item for one account (pure; exported for tests). */
export function footerItemFor(
  account: Account,
  status: SyncStatus | null,
  fetchError: string | undefined,
  several: boolean,
): FooterItem {
  const who = several ? `${account.email.split("@")[0]}: ` : "";
  const error = fetchError || status?.lastError || status?.health?.lastError || null;
  if (account.authStatus === "expired") {
    return { text: `${who}Sign-in expired`, tone: "attention", title: `${account.email}: sign-in expired. Reconnect to resume syncing.` };
  }
  if (error) {
    return { text: `${who}Mail sync failed`, tone: "attention", title: `${account.email}: ${connectErrorMessage(error)}` };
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

/** Publish the accounts' mail sync state to the footer while the page is mounted. */
export function useEmailSyncFooter(accounts: Account[]): void {
  const syncErrors = useEmailStore((s) => s.syncErrors);
  const [statuses, setStatuses] = useState<Record<number, SyncStatus | null>>({});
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
    () => accounts.slice(0, 6).map((a) => footerItemFor(a, statuses[a.id] ?? null, syncErrors[a.id], accounts.length > 1)),
    [accounts, statuses, syncErrors],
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
}
