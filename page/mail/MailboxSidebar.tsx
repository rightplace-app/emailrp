// Mailbox column of the Email Applet page (one account).
// Copied from Core UI `src/components/sidebar/MessagesView.tsx` (2026-12-11)
// and edited: one account, no account list, sign-in prompt, Inbox sub-view,
// add-account button, route changes or hover flyout. The two helpers at the
// bottom were removed from Core in 95c095a445 while still called there; they
// are restored verbatim from 95c095a445^.
import { useEffect, useMemo, useRef, useState } from "react";
import { useAtom, useAtomValue } from "jotai";
import { RefreshCw, ChevronRight, BarChart3, Settings, AlertTriangle } from "lucide-react";
import { ScrollArea } from "@rightplace/ui";
import { EditAccountModal } from "../settings/EditAccountModal";
import { useEmailStore, type Account, type Mailbox } from "./stores/emailStore";
import {
  selectedAccountIdAtom,
  selectedMailboxIdAtom,
  emailOverviewActiveAtom,
} from "./stores/emailAtoms";
import { getMailboxIcon, getMailboxDisplayName } from "./lib/mailboxIcons";

export default function MessagesView() {
  const boundAccountId = useAtomValue(selectedAccountIdAtom);
  const allAccounts = useEmailStore((s) => s.accounts);
  const accounts = useMemo(
    () => allAccounts.filter((a) => a.id === boundAccountId),
    [allAccounts, boundAccountId],
  );
  const mailboxes = useEmailStore((s) => s.mailboxes);
  const loading = useEmailStore((s) => s.loading);
  const loadMailboxes = useEmailStore((s) => s.loadMailboxes);
  const syncMailboxList = useEmailStore((s) => s.syncMailboxList);
  const startSync = useEmailStore((s) => s.startSync);
  const startServices = useEmailStore((s) => s.startServices);
  const [refreshing, setRefreshing] = useState(false);
  const servicesStartedRef = useRef(false);
  const [overviewActive, setOverviewActive] = useAtom(emailOverviewActiveAtom);

  // Start email services once the account is known
  useEffect(() => {
    if (accounts.length > 0 && !servicesStartedRef.current) {
      servicesStartedRef.current = true;
      startServices().catch(() => {
        servicesStartedRef.current = false;
      });
    }
  }, [accounts.length]);

  // Load the account's mailboxes
  useEffect(() => {
    for (const a of accounts) {
      if (!mailboxes[a.id]) {
        loadMailboxes(a.id).catch(() => {});
      }
    }
  }, [accounts.length]);

  async function handleRefresh() {
    if (refreshing || boundAccountId == null) return;
    setRefreshing(true);
    try {
      await syncMailboxList(boundAccountId);
      await startSync(boundAccountId);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="comp-messages-view flex flex-col flex-1 min-h-0 pt-2">
      {/* Header */}
      <div className="flex items-center justify-between px-3 pb-2 shrink-0">
        <span className="nav-section-title">Mailboxes</span>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="flex items-center justify-center w-5 h-5 rounded opacity-70 hover:opacity-100 hover:bg-foreground/5 disabled:opacity-70"
          title="Refresh"
        >
          <RefreshCw size={11} className={refreshing ? "animate-spin" : ""} />
        </button>
      </div>

      {/* Overview */}
      <div className="px-3 pb-2 shrink-0">
        <button
          onClick={() => setOverviewActive(true)}
          className={`comp-messages-view__overview flex items-center gap-2 w-full px-2 py-[5px] rounded-md text-left group ${
            overviewActive ? "bg-foreground/10" : "hover:bg-foreground/5"
          }`}
        >
          <BarChart3 size={13} className="shrink-0 opacity-70 group-hover:opacity-80" />
          <span className={`truncate flex-1 ${overviewActive ? "font-medium" : ""}`}>
            Overview
          </span>
        </button>
      </div>

      <div className="flex-1 overflow-hidden min-h-0 flex flex-col">
        <AccountView
          accounts={accounts}
          mailboxes={mailboxes}
          loading={loading}
          loadMailboxes={loadMailboxes}
        />
      </div>
    </div>
  );
}

// ── Account View ───────────────────────────────────────────────────

function AccountView({
  accounts,
  mailboxes,
  loading,
  loadMailboxes,
}: {
  accounts: Account[];
  mailboxes: Record<number, Mailbox[]>;
  loading: Record<string, boolean>;
  loadMailboxes: (accountId: number) => Promise<void>;
}) {
  const [, setSelectedAccountId] = useAtom(selectedAccountIdAtom);
  const [selectedMailboxId, setSelectedMailboxId] = useAtom(selectedMailboxIdAtom);
  const [overviewActive, setOverviewActive] = useAtom(emailOverviewActiveAtom);
  const [expanded, setExpanded] = useState(true);
  const [settingsAccount, setSettingsAccount] = useState<Account | null>(null);

  // With no saved mailbox for this Applet, open the account's Inbox.
  useEffect(() => {
    if (selectedMailboxId != null || accounts.length === 0) return;
    const account = accounts[0];
    const accountMbs = mailboxes[account.id];
    if (!accountMbs || accountMbs.length === 0) return;
    const inbox = accountMbs.find((m) => normalizeRole(m.role, m.name) === "inbox") ?? accountMbs[0];
    setSelectedAccountId(account.id);
    setSelectedMailboxId(inbox.id);
  }, [accounts, mailboxes, selectedMailboxId]);

  function toggleAccount(accountId: number) {
    setExpanded((prev) => {
      if (!prev && !mailboxes[accountId]) {
        loadMailboxes(accountId).catch(() => {});
      }
      return !prev;
    });
  }

  function handleMailboxClick(accountId: number, mailbox: Mailbox) {
    setOverviewActive(false);
    setSelectedAccountId(accountId);
    setSelectedMailboxId(mailbox.id);
  }

  return (
    <>
      <ScrollArea overflowX="hidden" className="comp-messages-view__account-view flex-1 min-h-0 px-1">
        {accounts.map((account) => {
          const accountMailboxes = mailboxes[account.id] || [];

          return (
            <div key={account.id} className="mb-1">
              {/* Account header */}
              <div className="comp-messages-view__account-header group flex items-center rounded-md hover:bg-foreground/5">
                <button
                  onClick={() => toggleAccount(account.id)}
                  className="flex items-center gap-1.5 flex-1 min-w-0 px-2 py-1 text-left"
                >
                  <ChevronRight
                    size={10}
                    className={`shrink-0 opacity-40 ${expanded ? "rotate-90" : ""}`}
                  />
                  <span className="font-medium truncate flex-1">
                    {account.displayName || account.email}
                  </span>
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
                      const isSelected = mb.id === selectedMailboxId && !overviewActive;
                      return (
                        <button
                          key={mb.id}
                          onClick={() => handleMailboxClick(account.id, mb)}
                          className={`flex items-center gap-2 w-full px-2 py-[5px] rounded-md text-left group ${
                            isSelected
                              ? "bg-foreground/10"
                              : "hover:bg-foreground/5"
                          }`}
                        >
                          <Icon size={13} className={`shrink-0 ${isSelected ? "opacity-90" : "opacity-50 group-hover:opacity-80"}`} />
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
      </ScrollArea>

      {settingsAccount && (
        <EditAccountModal
          open={!!settingsAccount}
          onClose={() => setSettingsAccount(null)}
          account={settingsAccount}
        />
      )}
    </>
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
