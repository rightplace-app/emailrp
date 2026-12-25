// Mailbox column of the Email Applet page: the Applet's accounts and their
// mailboxes. Copied from Core UI `src/components/sidebar/MessagesView.tsx`
// (2026-12-11) and edited: no account list of other Applets, sign-in prompt,
// Inbox sub-view, route changes or hover flyout. The two helpers at the bottom
// were removed from Core in 95c095a445 while still called there; they are
// restored verbatim from 95c095a445^.
//
// Owner, 2026-12-16: the column moves into the app's left sidebar
// (`ctx.sdk.workspaces.setSidebar`, model in lib/email-host-sidebar.ts) while
// the tab is focused; the in-page column stays for hosts and mounts without
// it. One Email Applet holds several accounts.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtom, useAtomValue } from "jotai";
import { RefreshCw, ChevronRight, BarChart3, Settings, AlertTriangle, Plus, Trash2 } from "lucide-react";
import { CopyContextIcon } from "./CopyContextIcon";
import { useAccountErrors } from "./hooks/useEmailSyncFooter";
import { mailboxOrderVersionAtom, moveIds, sortMailboxes, writeMailboxOrder } from "./lib/mailboxOrder";
import { useSetAtom } from "jotai";
import { ContextMenu, ScrollArea, useToast, type ContextMenuItem, type ContextMenuState } from "@rightplace/ui";
import { useSidebarHost, type SidebarAction } from "@rightplace/applet-sdk/v2";
import { EditAccountModal } from "../settings/EditAccountModal";
import { useEmailStore, type Account, type Mailbox } from "./stores/emailStore";
import {
  boundAccountIdsAtom,
  selectedAccountIdAtom,
  selectedMailboxIdAtom,
  emailOverviewActiveAtom,
  emailErrorsActiveAtom,
} from "./stores/emailAtoms";
import { getMailboxIcon, getMailboxDisplayName } from "./lib/mailboxIcons";
import { emailCtx } from "./lib/host";
import { useEmailAppletActions } from "./lib/appletActions";
import { buildEmailSidebarModel, parseItemId, TREE_ID } from "./lib/email-host-sidebar";
import { accountContext, copyContext, mailboxContext, type ContextRequest } from "./lib/copyContext";

/** Width of the in-page mailbox column. */
export const MAILBOX_COLUMN_WIDTH = 220;

export default function MailboxSidebar({ onHostSidebar }: { onHostSidebar?: (shown: boolean) => void }) {
  const boundIds = useAtomValue(boundAccountIdsAtom);
  const allAccounts = useEmailStore((s) => s.accounts);
  const accounts = useMemo(
    () => boundIds.map((id) => allAccounts.find((a) => a.id === id)).filter((a): a is Account => !!a),
    [allAccounts, boundIds],
  );
  const mailboxes = useEmailStore((s) => s.mailboxes);
  const loading = useEmailStore((s) => s.loading);
  const loadMailboxes = useEmailStore((s) => s.loadMailboxes);
  const syncMailboxList = useEmailStore((s) => s.syncMailboxList);
  const startSync = useEmailStore((s) => s.startSync);
  const startServices = useEmailStore((s) => s.startServices);
  const [refreshing, setRefreshing] = useState(false);
  const servicesStartedRef = useRef(false);
  const [overviewActive, setOverviewActiveRaw] = useAtom(emailOverviewActiveAtom);
  const [errorsActive, setErrorsActive] = useAtom(emailErrorsActiveAtom);
  const errors = useAccountErrors(accounts);
  // Overview, Errors and a mailbox are one choice: picking one leaves the others.
  const setOverviewActive = (active: boolean) => {
    setErrorsActive(false);
    setOverviewActiveRaw(active);
  };
  const showErrors = () => {
    setOverviewActiveRaw(false);
    setErrorsActive(true);
  };
  const [selectedAccountId, setSelectedAccountId] = useAtom(selectedAccountIdAtom);
  const [selectedMailboxId, setSelectedMailboxId] = useAtom(selectedMailboxIdAtom);
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(() => new Set());
  const [settingsAccount, setSettingsAccount] = useState<Account | null>(null);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const actions = useEmailAppletActions();
  const missingAddresses = actions?.missingAddresses ?? [];
  const removedElsewhere = actions?.removedElsewhere ?? [];

  // Start email services once an account is known
  useEffect(() => {
    if (accounts.length > 0 && !servicesStartedRef.current) {
      servicesStartedRef.current = true;
      startServices().catch(() => {
        servicesStartedRef.current = false;
      });
    }
  }, [accounts.length]);

  // Load each account's mailboxes; an account with none on this device fetches
  // its list from the server (a failure shows in the footer).
  useEffect(() => {
    for (const a of accounts) {
      if (!mailboxes[a.id]) {
        loadMailboxes(a.id)
          .then(() => {
            const list = useEmailStore.getState().mailboxes[a.id];
            if (!list || list.length === 0) {
              return syncMailboxList(a.id).then(() => startSync(a.id));
            }
          })
          .catch(() => {});
      }
    }
  }, [accounts]);

  // With no saved mailbox for this Applet, open the selected account's Inbox.
  useEffect(() => {
    if (selectedMailboxId != null || accounts.length === 0) return;
    const account = accounts.find((a) => a.id === selectedAccountId) ?? accounts[0];
    const accountMbs = mailboxes[account.id];
    if (!accountMbs || accountMbs.length === 0) return;
    const inbox = accountMbs.find((m) => normalizeRole(m.role, m.name) === "inbox") ?? accountMbs[0];
    setSelectedAccountId(account.id);
    setSelectedMailboxId(inbox.id);
  }, [accounts, mailboxes, selectedMailboxId, selectedAccountId]);

  async function handleRefresh() {
    if (refreshing || accounts.length === 0) return;
    setRefreshing(true);
    try {
      for (const a of accounts) {
        await syncMailboxList(a.id).catch(() => {});
        await startSync(a.id).catch(() => {});
      }
    } finally {
      setRefreshing(false);
    }
  }

  function toggleAccount(accountId: number) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(accountId)) {
        next.delete(accountId);
        if (!mailboxes[accountId]) loadMailboxes(accountId).catch(() => {});
      } else {
        next.add(accountId);
      }
      return next;
    });
  }

  function handleMailboxClick(accountId: number, mailboxId: number) {
    setOverviewActive(false);
    if (accountId !== selectedAccountId) setSelectedAccountId(accountId);
    setSelectedMailboxId(mailboxId);
  }

  const showToast = useToast();
  const copy = useCallback((input: ContextRequest) => {
    copyContext(input)
      .then((rpid) => showToast({ title: rpid ? `Copied ${rpid}` : "Copied context", severity: "success" }))
      .catch(() => showToast({ title: "Could not copy context", severity: "error" }));
  }, [showToast]);

  const buildAccountMenu = useCallback((account: Account): ContextMenuItem[] => [
    { label: "Account settings", icon: Settings, onAction: () => setSettingsAccount(account) },
    { label: "Copy context", icon: CopyContextIcon, onAction: () => copy(accountContext(account)) },
    { label: "", separator: true, onAction: () => {} },
    {
      label: "Remove from this Applet",
      icon: Trash2,
      danger: true,
      onAction: () => { void actions?.removeFromApplet(account); },
    },
  ], [actions, copy]);

  const buildMailboxMenu = useCallback((account: Account, mb: Mailbox): ContextMenuItem[] => [
    {
      label: "Copy context",
      icon: CopyContextIcon,
      onAction: () => copy(mailboxContext(account, mb, getMailboxDisplayName(mb.name, mb.path))),
    },
  ], [copy]);

  // ── Order (owner, 2026-12-16: accounts and mailboxes are reordered by dragging) ──
  const orderVersion = useAtomValue(mailboxOrderVersionAtom);
  const bumpOrder = useSetAtom(mailboxOrderVersionAtom);
  const orderedMailboxes = useMemo(() => {
    const out: Record<number, Mailbox[]> = { ...mailboxes };
    for (const a of accounts) {
      if (mailboxes[a.id]) out[a.id] = sortMailboxes(a.email, mailboxes[a.id]);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mailboxes, accounts, orderVersion]);

  /** Move accounts (ids) before `beforeId`; the order is the Applet's address list. */
  const reorderAccounts = (ids: number[], beforeId: number | null) => {
    const next = moveIds(accounts.map((a) => a.id), ids, beforeId);
    const emails = next.map((id) => accounts.find((a) => a.id === id)?.email).filter((e): e is string => !!e);
    void actions?.reorderAccounts(emails);
  };
  /** Move mailboxes of one account before `beforeId`; kept on this device. */
  const reorderMailboxes = (accountId: number, ids: number[], beforeId: number | null) => {
    const account = accounts.find((a) => a.id === accountId);
    const list = orderedMailboxes[accountId];
    if (!account || !list) return;
    const next = moveIds(list.map((mb) => mb.id), ids, beforeId);
    writeMailboxOrder(account.email, next.map((id) => list.find((mb) => mb.id === id)?.path).filter((p): p is string => !!p));
    bumpOrder((v) => v + 1);
  };

  // In-page drag: rows move among their siblings (accounts, or one account's mailboxes).
  const [drag, setDrag] = useState<{ kind: "account" | "mailbox"; accountId: number; id: number } | null>(null);
  const dropBefore = (e: React.DragEvent<HTMLElement>, id: number, siblings: number[]): number | null => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.clientY < rect.top + rect.height / 2) return id;
    const i = siblings.indexOf(id);
    return i >= 0 && i < siblings.length - 1 ? siblings[i + 1] : null;
  };

  // ── Host sidebar ──────────────────────────────────────────────────
  const model = useMemo(() => buildEmailSidebarModel({
    accounts,
    mailboxes: orderedMailboxes,
    loading,
    collapsed,
    selectedMailboxId,
    selectedAccountId,
    overviewActive,
    errorCount: errors.length,
    errorsActive,
    missingAddresses,
    removedElsewhere,
    refreshing,
    isHidden: (mb) => isImapNamespace(mb.name),
  }), [accounts, orderedMailboxes, loading, collapsed, selectedMailboxId, selectedAccountId, overviewActive, errors.length, errorsActive, missingAddresses, removedElsewhere, refreshing]);

  const onAction = (action: SidebarAction, host: { presentMenu(token: string, items: ContextMenuItem[]): void }) => {
    switch (action.type) {
      case "toolbar":
        if (action.id === "addAccount") actions?.openAddEmail(null);
        else if (action.id === "refresh") void handleRefresh();
        return;
      case "select": {
        if (action.blockId !== TREE_ID) return;
        const target = parseItemId(action.id);
        if (!target) return;
        if (target.kind === "overview") setOverviewActive(true);
        else if (target.kind === "errors") showErrors();
        else if (target.kind === "mailbox") handleMailboxClick(target.accountId, target.mailboxId);
        else if (target.kind === "account") toggleAccount(target.accountId);
        else if (target.kind === "missing") actions?.openAddEmail(target.address);
        return;
      }
      case "expand": {
        if (action.blockId !== TREE_ID) return;
        const open = new Set(action.expanded);
        setCollapsed(new Set(accounts.filter((a) => !open.has(`account:${a.id}`)).map((a) => a.id)));
        for (const a of accounts) {
          if (open.has(`account:${a.id}`) && !mailboxes[a.id]) loadMailboxes(a.id).catch(() => {});
        }
        return;
      }
      case "reorder": {
        // Tree reorder among siblings (hosts that offer it); `ids` share one parent.
        if ((action as { blockId: string }).blockId !== TREE_ID) return;
        const targets = action.ids.map(parseItemId);
        const before = action.beforeId ? parseItemId(action.beforeId) : null;
        if (targets.every((t) => t?.kind === "account")) {
          const ids = targets.map((t) => (t as { accountId: number }).accountId);
          // Errors and Overview sit above the accounts, a missing address below them.
          const beforeAccount = before?.kind === "account"
            ? before.accountId
            : before?.kind === "overview" || before?.kind === "errors"
              ? accounts[0]?.id ?? null
              : null;
          reorderAccounts(ids, beforeAccount);
        } else if (targets.every((t) => t?.kind === "mailbox")) {
          const first = targets[0] as { accountId: number };
          const ids = targets
            .filter((t) => (t as { accountId: number }).accountId === first.accountId)
            .map((t) => (t as { mailboxId: number }).mailboxId);
          reorderMailboxes(first.accountId, ids, before?.kind === "mailbox" ? before.mailboxId : null);
        }
        return;
      }
      case "contextMenu": {
        const target = action.id ? parseItemId(action.id) : null;
        if (target?.kind !== "account" && target?.kind !== "mailbox") return;
        const account = accounts.find((a) => a.id === target.accountId);
        if (!account) return;
        if (target.kind === "account") {
          host.presentMenu(action.token, buildAccountMenu(account));
        } else {
          const mb = (mailboxes[account.id] ?? []).find((m) => m.id === target.mailboxId);
          if (mb) host.presentMenu(action.token, buildMailboxMenu(account, mb));
        }
        return;
      }
      default:
        return;
    }
  };

  let ctx: ReturnType<typeof emailCtx> | null = null;
  try { ctx = emailCtx(); } catch { ctx = null; }
  const { hostSidebar } = useSidebarHost({
    ctx: ctx as ReturnType<typeof emailCtx>,
    model: ctx ? model : null,
    onAction: (action, host) => onAction(action, host as { presentMenu(token: string, items: ContextMenuItem[]): void }),
  });
  useEffect(() => {
    onHostSidebar?.(hostSidebar);
  }, [hostSidebar, onHostSidebar]);

  const modals = (
    <>
      {settingsAccount && (
        <EditAccountModal
          open={!!settingsAccount}
          onClose={() => setSettingsAccount(null)}
          account={settingsAccount}
        />
      )}
      <ContextMenu state={menu} onClose={() => setMenu(null)} />
    </>
  );

  if (hostSidebar) return modals;

  return (
    <div style={{ width: MAILBOX_COLUMN_WIDTH }} className="page-messages__mailboxes shrink-0 border-r-[0.5px] border-border overflow-y-auto">
      <div className="comp-messages-view flex flex-col flex-1 min-h-0 h-full pt-2">
        {/* Header */}
        <div className="flex items-center justify-between px-3 pb-2 shrink-0">
          <span className="nav-section-title">Mailboxes</span>
          <div className="comp-messages-view__header-actions flex items-center gap-0.5">
            <button
              onClick={() => actions?.openAddEmail(null)}
              className="comp-messages-view__add-account flex items-center justify-center w-5 h-5 rounded opacity-70 hover:opacity-100 hover:bg-foreground/5"
              title="Add email account"
              aria-label="Add email account"
            >
              <Plus size={12} />
            </button>
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="comp-messages-view__refresh flex items-center justify-center w-5 h-5 rounded opacity-70 hover:opacity-100 hover:bg-foreground/5 disabled:opacity-70"
              title="Refresh"
            >
              <RefreshCw size={11} className={refreshing ? "animate-spin" : ""} />
            </button>
          </div>
        </div>

        {/* Errors (only while an account has one) */}
        {errors.length > 0 && (
          <div className="px-3 pb-1 shrink-0">
            <button
              onClick={showErrors}
              className={`comp-messages-view__errors flex items-center gap-2 w-full px-2 py-[5px] rounded-md text-left group ${
                errorsActive ? "bg-foreground/10" : "hover:bg-foreground/5"
              }`}
            >
              <AlertTriangle size={13} className="shrink-0 text-amber-500" />
              <span className={`truncate flex-1 ${errorsActive ? "font-medium" : ""}`}>Errors</span>
              <span className="comp-messages-view__errors-count text-[11px] tabular-nums text-muted-foreground">{errors.length}</span>
            </button>
          </div>
        )}

        {/* Overview */}
        <div className="px-3 pb-2 shrink-0">
          <button
            onClick={() => setOverviewActive(true)}
            className={`comp-messages-view__overview flex items-center gap-2 w-full px-2 py-[5px] rounded-md text-left group ${
              overviewActive && !errorsActive ? "bg-foreground/10" : "hover:bg-foreground/5"
            }`}
          >
            <BarChart3 size={13} className="shrink-0 opacity-70 group-hover:opacity-80" />
            <span className={`truncate flex-1 ${overviewActive ? "font-medium" : ""}`}>
              Overview
            </span>
          </button>
        </div>

        <div className="flex-1 overflow-hidden min-h-0 flex flex-col">
          <ScrollArea overflowX="hidden" className="comp-messages-view__account-view flex-1 min-h-0 px-1">
            {accounts.map((account) => {
              const accountMailboxes = orderedMailboxes[account.id] || [];
              const accountIds = accounts.map((a) => a.id);
              const expanded = !collapsed.has(account.id);

              return (
                <div
                  key={account.id}
                  className="comp-messages-view__account mb-1"
                  data-rp-id={String(account.id)}
                  data-rp-type="email.account"
                  data-rp-label={account.email}
                >
                  {/* Account header */}
                  <div
                    className="comp-messages-view__account-header group flex items-center rounded-md hover:bg-foreground/5"
                    draggable={accounts.length > 1}
                    onDragStart={(e) => {
                      setDrag({ kind: "account", accountId: account.id, id: account.id });
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => setDrag(null)}
                    onDragOver={(e) => { if (drag?.kind === "account") e.preventDefault(); }}
                    onDrop={(e) => {
                      if (drag?.kind !== "account") return;
                      e.preventDefault();
                      reorderAccounts([drag.id], dropBefore(e, account.id, accountIds));
                      setDrag(null);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setMenu({ x: e.clientX, y: e.clientY, items: buildAccountMenu(account) });
                    }}
                  >
                    <button
                      onClick={() => toggleAccount(account.id)}
                      className="flex items-center gap-1.5 flex-1 min-w-0 px-2 py-1 text-left"
                    >
                      <ChevronRight
                        size={10}
                        className={`shrink-0 opacity-70 ${expanded ? "rotate-90" : ""}`}
                      />
                      <span className="font-medium truncate flex-1">
                        {account.displayName || account.email}
                      </span>
                      {removedElsewhere.some((address) => address.trim().toLowerCase() === account.email.trim().toLowerCase()) && (
                        <span
                          className="comp-messages-view__removed-badge shrink-0 text-[11px] text-amber-500"
                          title="Removed from this Applet on another computer. Choose Remove here or Keep above the mail."
                          aria-label="Removed from this Applet on another computer. Choose Remove here or Keep above the mail."
                        >
                          Removed
                        </span>
                      )}
                      {account.authStatus === "expired" && (
                        <AlertTriangle
                          size={12}
                          className="comp-messages-view__auth-warning shrink-0 text-amber-500 opacity-90"
                          aria-label="Sign-in expired"
                        />
                      )}
                    </button>
                    <button
                      onClick={() => setSettingsAccount(account)}
                      title="Account settings"
                      aria-label="Account settings"
                      className="comp-messages-view__account-settings-btn shrink-0 flex items-center justify-center px-1.5 py-1 mr-1 rounded opacity-70 hover:opacity-100 hover:bg-foreground/10"
                    >
                      <Settings size={13} />
                    </button>
                  </div>

                  {/* Mailboxes */}
                  {expanded && (
                    <div className="ml-2">
                      {loading[`mailboxes_${account.id}`] && accountMailboxes.length === 0 ? (
                        <div className="px-4 py-2">
                          <div className="">Loading...</div>
                        </div>
                      ) : (
                        accountMailboxes.filter((mb) => !isImapNamespace(mb.name)).map((mb) => {
                          const Icon = getMailboxIcon(mb.role, mb.name);
                          const displayName = getMailboxDisplayName(mb.name, mb.path);
                          const isSelected = mb.id === selectedMailboxId && !overviewActive && !errorsActive;
                          return (
                            <button
                              key={mb.id}
                              onClick={() => handleMailboxClick(account.id, mb.id)}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                setMenu({ x: e.clientX, y: e.clientY, items: buildMailboxMenu(account, mb) });
                              }}
                              draggable
                              onDragStart={(e) => {
                                setDrag({ kind: "mailbox", accountId: account.id, id: mb.id });
                                e.dataTransfer.effectAllowed = "move";
                              }}
                              onDragEnd={() => setDrag(null)}
                              onDragOver={(e) => { if (drag?.kind === "mailbox" && drag.accountId === account.id) e.preventDefault(); }}
                              onDrop={(e) => {
                                if (drag?.kind !== "mailbox" || drag.accountId !== account.id) return;
                                e.preventDefault();
                                const siblings = accountMailboxes.filter((m) => !isImapNamespace(m.name)).map((m) => m.id);
                                reorderMailboxes(account.id, [drag.id], dropBefore(e, mb.id, siblings));
                                setDrag(null);
                              }}
                              data-rp-id={String(mb.id)}
                              data-rp-type="email.mailbox"
                              data-rp-label={displayName}
                              className={`comp-messages-view__mailbox flex items-center gap-2 w-full px-2 py-[5px] rounded-md text-left group ${
                                isSelected
                                  ? "bg-foreground/10"
                                  : "hover:bg-foreground/5"
                              }`}
                            >
                              <Icon size={13} className={`shrink-0 ${isSelected ? "opacity-90" : "opacity-70 group-hover:opacity-80"}`} />
                              <span className={`truncate flex-1 ${isSelected ? "font-medium" : ""}`}>
                                {displayName}
                              </span>
                              {mb.unseenCount > 0 && (
                                <span className="comp-messages-view__unseen-count text-[11px] tabular-nums text-muted-foreground">
                                  {mb.unseenCount}
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {missingAddresses.map((address) => (
              <button
                key={address}
                onClick={() => actions?.openAddEmail(address)}
                title="Not connected on this device. Click to connect."
                className="comp-messages-view__missing-account flex items-center gap-1.5 w-full px-2 py-1 rounded-md text-left opacity-70 hover:opacity-100 hover:bg-foreground/5"
              >
                <span className="truncate flex-1">{address}</span>
                <span className="comp-messages-view__missing-badge text-[11px]">Not connected</span>
              </button>
            ))}
          </ScrollArea>
        </div>
      </div>
      {modals}
    </div>
  );
}

// ── Helpers (restored from 95c095a445^) ────────────────────────────

/** Returns true for virtual IMAP namespace containers (e.g. "[Gmail]", "[Google Mail]"). */
function isImapNamespace(name: string): boolean {
  const n = name.toLowerCase();
  return n === "[gmail]" || n === "[google mail]";
}

/** Normalize a mailbox role/name to a canonical role key. */
function normalizeRole(role: string | null, name: string): string | null {
  // Check explicit role first
  if (role) {
    const r = role.toLowerCase().replace(/^\\/, "");
    if (r === "inbox") return "inbox";
    if (r === "sent") return "sent";
    if (r === "drafts") return "drafts";
    if (r === "trash") return "trash";
    if (r === "junk" || r === "spam") return "junk";
    if (r === "archive") return "archive";
    if (r === "all") return "all";
    if (r === "flagged" || r === "starred") return "flagged";
    if (r === "important") return "important";
    return r;
  }

  // Fall back to name
  const n = name.toLowerCase();
  // Skip virtual IMAP namespace containers (e.g. "[Gmail]", "[Google Mail]")
  if (n === "[gmail]" || n === "[google mail]") return null;
  if (n === "inbox") return "inbox";
  if (n.includes("sent")) return "sent";
  if (n.includes("draft")) return "drafts";
  if (n.includes("trash") || n.includes("deleted")) return "trash";
  if (n.includes("spam") || n.includes("junk")) return "junk";
  if (n.includes("archive")) return "archive";
  if (n === "all mail" || n === "[gmail]/all mail") return "all";
  if (n.includes("star") || n.includes("flag")) return "flagged";
  if (n.includes("important")) return "important";

  // Uncategorized — still include it with the name as role
  return n;
}
