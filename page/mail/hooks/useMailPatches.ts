// Keep the Email page's stores current from Core's `email-patch` events
// (a page holding `email:read` hears them; Core main 4d0ec838d). Adapted from
// Core UI's `hooks/useEmailPatchListener.ts` (2026-12-11) for one account in
// the lowest class: the same reloads; the new-mail toasts stay with Core.
// Also opens the composer when another Applet asks (`@rightplace/email.compose`,
// sent by the `openCompose` method) for this Email Resource.
import { useEffect, useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { useEmailStore } from "../stores/emailStore";
import {
  composeModeAtom,
  composeOpenAtom,
  composeReplyToIdAtom,
  composeToAtom,
  connectionStatusAtom,
  selectedAccountIdAtom,
  selectedMailboxIdAtom,
  syncProgressAtom,
} from "../stores/emailAtoms";
import { emailCtx, listen } from "../lib/host";

type Patch = { type: string; [key: string]: unknown };

export function useMailPatches(): void {
  const accountId = useAtomValue(selectedAccountIdAtom);
  const mailboxId = useAtomValue(selectedMailboxIdAtom);
  const setSyncProgress = useSetAtom(syncProgressAtom);
  const setConnectionStatus = useSetAtom(connectionStatusAtom);
  const setComposeOpen = useSetAtom(composeOpenAtom);
  const setComposeMode = useSetAtom(composeModeAtom);
  const setComposeReplyToId = useSetAtom(composeReplyToIdAtom);
  const setComposeTo = useSetAtom(composeToAtom);
  const mailboxRef = useRef(mailboxId);
  mailboxRef.current = mailboxId;
  const accountRef = useRef(accountId);
  accountRef.current = accountId;

  useEffect(() => {
    const store = () => useEmailStore.getState();
    const reloadThreads = (id: number | undefined) => {
      if (id && id === mailboxRef.current) void store().loadThreads(id, 50, undefined, { force: true }).catch(() => {});
    };
    const reloadMailboxes = () => {
      if (accountRef.current) void store().loadMailboxes(accountRef.current).catch(() => {});
    };
    const off = listen<Patch>("email-patch", ({ payload: patch }) => {
      if (!patch || typeof patch.type !== "string") return;
      switch (patch.type) {
        case "EmailDataChanged": {
          const ids = Array.isArray(patch.mailboxIds) ? (patch.mailboxIds as number[]) : [];
          if (mailboxRef.current && (ids.length === 0 || ids.includes(mailboxRef.current))) reloadThreads(mailboxRef.current);
          reloadMailboxes();
          break;
        }
        case "EmailAccountsChanged":
          void store().loadAccounts().catch(() => {});
          break;
        case "EmailMailboxesChanged":
        case "EmailMailboxCountsChanged":
          reloadMailboxes();
          break;
        case "EmailNewMessages":
          if (patch.typedDataChanged !== true) reloadThreads(patch.mailboxId as number);
          break;
        case "EmailFlagsChanged":
          reloadThreads(patch.mailboxId as number);
          break;
        case "SyncProgress": {
          const d = patch.data as Record<string, unknown> | undefined;
          if (!d) break;
          const phase = d.phase as string;
          setSyncProgress((prev) => ({
            ...prev,
            [`${d.account_id}`]: {
              accountId: d.account_id as number,
              mailboxId: d.mailbox_id as number,
              phase,
              total: d.total as number,
              fetched: d.fetched as number,
              percent: d.percent as number,
            },
          }));
          if (phase?.startsWith("completed:")) reloadThreads(d.mailbox_id as number);
          break;
        }
        case "EmailConnectionStatus":
          setConnectionStatus((prev) => ({ ...prev, [patch.accountId as number]: patch.status as string }));
          break;
        case "EmailAuthStatusChanged":
          if (patch.accountId && patch.authStatus) {
            store().setAccountAuthStatus(patch.accountId as number, patch.authStatus as string);
          }
          break;
      }
    });
    const offCompose = listen<{ resourceId?: string; mode?: string; replyToId?: number | null }>(
      "@rightplace/email.compose",
      ({ payload }) => {
        if (!payload || payload.resourceId !== emailCtx().resourceId) return;
        const mode = payload.mode;
        setComposeMode(mode === "reply" || mode === "replyAll" || mode === "forward" ? mode : "new");
        setComposeReplyToId(typeof payload.replyToId === "number" ? payload.replyToId : null);
        setComposeTo([]);
        setComposeOpen(true);
      },
    );
    return () => {
      void off.then((fn) => fn());
      void offCompose.then((fn) => fn());
    };
  }, [setSyncProgress, setConnectionStatus, setComposeOpen, setComposeMode, setComposeReplyToId, setComposeTo]);
}
