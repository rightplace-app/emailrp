import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { Mail, Pencil, Trash2, Loader2, RefreshCw, Bell, Plus, Keyboard, FileSignature } from "lucide-react";
import {
  SettingsPanel,
  SettingsSection,
  Modal,
  Button,
  Switch,
  useConfirm,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  MultiSelect,
} from "@rightplace/ui";
import { useEmailStore, type Account } from "../mail/stores/emailStore";
import { EditAccountModal } from "./EditAccountModal";
import { uiStore } from "./desktopPreferences";
import { invoke, listen } from "../mail/lib/host";
import { useAtomValue, useSetAtom } from "jotai";
import { syncProgressAtom } from "../mail/stores/emailAtoms";
import TipTapEditor from "./TipTapEditor";
import {
  getShortcuts,
  saveShortcutOverride,
  getDisabledActions,
  setShortcutEnabled,
  type ShortcutDef,
} from "./emailShortcuts";

interface SignatureRow {
  id: number;
  name: string;
  bodyHtml: string;
  createdAt: string;
  updatedAt: string;
}

interface AccountSignatureRow {
  accountId: number;
  signatureId: number;
}

// ── Account Row ─────────────────────────────────────────────────

function AccountRow({
  account,
  onEdit,
  isLast,
}: {
  account: Account;
  onEdit: () => void;
  isLast: boolean;
}) {
  return (
    <div
      className={`comp-messages-settings__account-row flex items-center gap-3 min-h-11 px-4 py-2 ${
        isLast ? "" : "border-b border-border/20"
      }`}
    >
      <Mail size={14} className="comp-messages-settings__account-icon shrink-0 opacity-70" />
      <div className="comp-messages-settings__account-info flex-1 min-w-0">
        <div className="comp-messages-settings__account-name truncate font-medium">
          {account.displayName || account.email}
        </div>
        {account.displayName && (
          <div className="comp-messages-settings__account-email truncate opacity-70">
            {account.email}
          </div>
        )}
      </div>
      <span className="comp-messages-settings__account-provider shrink-0 opacity-70 text-xs capitalize">
        {account.provider}
      </span>
      <button
        onClick={onEdit}
        className="comp-messages-settings__edit shrink-0 h-6 w-6 flex items-center justify-center rounded hover:bg-foreground/5 opacity-70 hover:opacity-100"
        title="Edit"
      >
        <Pencil size={12} />
      </button>
    </div>
  );
}

// ── Sync Status ─────────────────────────────────────────────────

interface SyncStatus {
  pending: number;
  running: number;
  completed: number;
  total: number;
  runningMailbox: string | null;
}

function AccountSyncStatus({ account }: { account: Account }) {
  const mailboxes = useEmailStore((s) => s.mailboxes);
  const loadMailboxes = useEmailStore((s) => s.loadMailboxes);
  const purgeAccount = useEmailStore((s) => s.purgeAccount);
  const confirm = useConfirm();
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [mailboxCount, setMailboxCount] = useState(0);
  const [totalMessages, setTotalMessages] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [purging, setPurging] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const syncProgress = useAtomValue(syncProgressAtom);
  const progress = syncProgress[`${account.id}`];

  const isSyncing = syncStatus ? syncStatus.pending + syncStatus.running > 0 : false;

  const fetchStatus = useCallback(async () => {
    try {
      const status = await invoke<SyncStatus>("email_sync_status", { accountId: account.id });
      setSyncStatus(status);
    } catch {
      // silently fail
    }
  }, [account.id]);

  useEffect(() => {
    loadMailboxes(account.id).catch(() => {});
  }, [account.id]);

  // Derive mailbox count and total messages from the mailboxes store
  useEffect(() => {
    const mbs = mailboxes[account.id];
    if (!mbs) return;
    setMailboxCount(mbs.length);
    setTotalMessages(mbs.reduce((sum, mb) => sum + (mb.totalMessages || 0), 0));
  }, [mailboxes[account.id]]);

  // Initial fetch + poll while syncing
  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    if (isSyncing) {
      pollRef.current = setInterval(fetchStatus, 3000);
    } else if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [isSyncing, fetchStatus]);

  async function handleSync() {
    setSyncing(true);
    try {
      await invoke("email_start_sync", { accountId: account.id });
      setTimeout(() => {
        fetchStatus();
        setSyncing(false);
      }, 1500);
    } catch {
      setSyncing(false);
    }
  }

  async function handlePurge() {
    const confirmed = await confirm({
      title: "Purge and re-sync?",
      description: `This will delete all synced data for "${account.email}" (mailboxes, messages, threads) and start a fresh sync. The account itself will not be removed.`,
      confirmLabel: "Purge",
      variant: "danger",
    });
    if (!confirmed) return;
    setPurging(true);
    try {
      await purgeAccount(account.id);
      await invoke("email_sync_mailbox_list", { accountId: account.id }).catch(() => {});
      await invoke("email_start_sync", { accountId: account.id }).catch(() => {});
      setTimeout(() => {
        fetchStatus();
        loadMailboxes(account.id).catch(() => {});
        setPurging(false);
      }, 2000);
    } catch {
      setPurging(false);
    }
  }

  // Progress bar percentages
  const barPercent = syncStatus && syncStatus.total > 0
    ? Math.round(((syncStatus.completed + syncStatus.running) / syncStatus.total) * 100)
    : 0;

  return (
    <div className="comp-messages-settings__sync-row px-4 py-2.5">
      {/* Top line: email · stats · actions */}
      <div className="comp-messages-settings__sync-top flex items-center gap-3">
        <div className="comp-messages-settings__sync-stats flex-1 min-w-0 flex items-center gap-2 opacity-70">
          <span className="comp-messages-settings__sync-email truncate">{account.email}</span>
          <span className="comp-messages-settings__sync-sep opacity-70">·</span>
          <span className="comp-messages-settings__sync-mailboxes">{mailboxCount} mailboxes</span>
          <span className="comp-messages-settings__sync-sep opacity-70">·</span>
          <span className="comp-messages-settings__sync-messages">{totalMessages.toLocaleString()} messages</span>
          {!isSyncing && syncStatus && (
            <>
              <span className="comp-messages-settings__sync-sep opacity-70">·</span>
              <span className="comp-messages-settings__sync-idle text-green-500">idle</span>
            </>
          )}
        </div>
        <button
          onClick={handlePurge}
          disabled={purging || syncing}
          className="comp-messages-settings__purge-btn shrink-0 flex items-center gap-1 px-2 h-6 rounded font-medium text-red-400 border border-red-500/20 hover:bg-red-500/10 disabled:opacity-70"
          title="Purge and re-sync"
        >
          <Trash2 size={10} />
          {purging ? "Purging…" : "Purge"}
        </button>
        <button
          onClick={handleSync}
          disabled={syncing || purging || isSyncing}
          className="comp-messages-settings__sync-btn shrink-0 h-6 w-6 flex items-center justify-center rounded hover:bg-foreground/5 opacity-70 hover:opacity-100 disabled:opacity-70"
          title="Sync now"
        >
          <RefreshCw size={12} className={syncing || isSyncing ? "animate-spin" : ""} />
        </button>
      </div>

      {/* Progress bar + details (only while syncing) */}
      {isSyncing && syncStatus && syncStatus.total > 0 && (
        <div className="comp-messages-settings__sync-progress mt-2 space-y-1">
          <div className="comp-messages-settings__sync-bar h-1 rounded-full bg-foreground/10 overflow-hidden">
            <div
              className="comp-messages-settings__sync-bar-fill h-full rounded-full bg-primary"
              style={{ width: `${barPercent}%` }}
            />
          </div>
          <div className="comp-messages-settings__sync-details flex items-center justify-between opacity-70">
            <span className="comp-messages-settings__sync-detail-text">
              {progress && progress.phase?.startsWith("syncing:")
                ? `Syncing ${syncStatus.runningMailbox || "..."} — ${progress.fetched} / ${progress.total} messages`
                : `${syncStatus.completed} / ${syncStatus.total} mailboxes`}
            </span>
            <span className="comp-messages-settings__sync-percent">{barPercent}%</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Shortcuts Modal ─────────────────────────────────────────────

function ShortcutsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [shortcuts, setShortcuts] = useState<ShortcutDef[]>(getShortcuts);
  const [disabled, setDisabled] = useState<Set<string>>(getDisabledActions);
  const [recording, setRecording] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setShortcuts(getShortcuts());
      setDisabled(getDisabledActions());
      setRecording(null);
    }
  }, [open]);

  useEffect(() => {
    if (!recording) return;
    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      const parts: string[] = [];
      if (e.shiftKey && e.key !== "Shift") parts.push("Shift");
      if (e.ctrlKey) parts.push("Ctrl");
      if (e.metaKey) parts.push("Meta");
      if (
        e.key !== "Shift" &&
        e.key !== "Control" &&
        e.key !== "Meta" &&
        e.key !== "Alt"
      ) {
        parts.push(e.key);
      }
      if (parts.length > 0 && parts[parts.length - 1] !== "Shift") {
        const newKey = parts.join("+");
        saveShortcutOverride(recording, newKey);
        setShortcuts(getShortcuts());
        setRecording(null);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [recording]);

  function handleToggleEnabled(action: string) {
    const isEnabled = !disabled.has(action);
    setShortcutEnabled(action, !isEnabled);
    setDisabled(getDisabledActions());
  }


  return (
    <Modal open={open} onClose={onClose} maxWidth={520}>
      <Modal.Header>Email shortcuts</Modal.Header>
      <Modal.Body className="!p-0">
        <div className="comp-shortcuts-modal p-3">
          <table className="comp-shortcuts-modal__table w-full">
            <thead className="comp-shortcuts-modal__thead">
              <tr className="comp-shortcuts-modal__head-row">
                <th className="comp-shortcuts-modal__th text-left py-1 font-medium text-muted-foreground">
                  Action
                </th>
                <th className="comp-shortcuts-modal__th text-left py-1 font-medium text-muted-foreground">
                  Shortcut
                </th>
                <th className="comp-shortcuts-modal__th py-1 font-medium text-muted-foreground w-9" />
              </tr>
            </thead>
            <tbody className="comp-shortcuts-modal__tbody">
              {shortcuts.map((s) => {
                const isEnabled = !disabled.has(s.action);
                return (
                  <tr
                    key={s.action}
                    className="comp-shortcuts-modal__row border-t border-border/20"
                  >
                    <td className={`comp-shortcuts-modal__label py-1.5 ${!isEnabled ? "opacity-70" : ""}`}>
                      {s.label}
                    </td>
                    <td className={`comp-shortcuts-modal__key py-1.5 ${!isEnabled ? "opacity-70" : ""}`}>
                      <button
                        className="comp-shortcuts-modal__record"
                        onClick={() => setRecording(s.action)}
                      >
                        <kbd
                          className={`comp-shortcuts-modal__kbd font-sans bg-muted px-1.5 py-0.5 rounded text-xs ${
                            recording === s.action
                              ? "animate-pulse ring-1 ring-primary"
                              : ""
                          }`}
                        >
                          {recording === s.action ? "Press key…" : s.key}
                        </kbd>
                      </button>
                    </td>
                    <td className="comp-shortcuts-modal__toggle-cell py-1.5 text-right">
                      <Switch
                        className="comp-shortcuts-modal__switch"
                        checked={isEnabled}
                        onCheckedChange={() => handleToggleEnabled(s.action)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Modal.Body>
      <Modal.Footer className="justify-end">
        <button
          onClick={onClose}
          className="comp-shortcuts-modal__close px-3 py-1.5 rounded-md hover:bg-foreground/5"
        >
          Close
        </button>
      </Modal.Footer>
    </Modal>
  );
}

// ── Signatures Modal ────────────────────────────────────────────

function SignaturesModal({
  open,
  onClose,
  accounts,
  initialSignatureId,
  createOnOpen,
}: {
  open: boolean;
  onClose: () => void;
  accounts: Account[];
  initialSignatureId?: number | null;
  createOnOpen?: boolean;
}) {
  const [signatures, setSignatures] = useState<SignatureRow[]>([]);
  const [assignments, setAssignments] = useState<AccountSignatureRow[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editHtml, setEditHtml] = useState("");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const confirm = useConfirm();
  const nameInputRef = useRef<HTMLInputElement>(null);

  const selected = signatures.find((s) => s.id === selectedId) ?? null;

  async function loadData() {
    try {
      const [sigs, assigns] = await Promise.all([
        invoke<SignatureRow[]>("email_list_signatures"),
        invoke<AccountSignatureRow[]>("email_get_account_signatures"),
      ]);
      setSignatures(sigs);
      setAssignments(assigns);
      return sigs;
    } catch (err) {
      console.error("[signatures] loadData failed:", err);
      return [];
    }
  }

  useEffect(() => {
    if (open) {
      loadData().then((sigs) => {
        if (createOnOpen) {
          handleCreate();
          return;
        }
        const target = initialSignatureId != null
          ? sigs.find((s) => s.id === initialSignatureId)
          : null;
        const sel = target || (sigs.length > 0 ? sigs[0] : null);
        if (sel) {
          setSelectedId(sel.id);
          setEditName(sel.name);
          setEditHtml(sel.bodyHtml);
        } else {
          setSelectedId(null);
          setEditName("");
          setEditHtml("");
        }
        setDirty(false);
      });
    }
  }, [open]);

  useEffect(() => {
    if (selected) {
      setEditName(selected.name);
      setEditHtml(selected.bodyHtml);
      setDirty(false);
    }
  }, [selectedId]);

  async function handleCreate() {
    try {
      const id = await invoke<number>("email_create_signature", {
        name: "Untitled",
        bodyHtml: "",
      });
      const sigs = await loadData();
      setSelectedId(id);
      const created = sigs.find((s) => s.id === id);
      if (created) {
        setEditName(created.name);
        setEditHtml(created.bodyHtml);
        setDirty(false);
      }
      // Focus name input so user can immediately rename
      requestAnimationFrame(() => nameInputRef.current?.select());
    } catch (err) {
      console.error("[signatures] create failed:", err);
    }
  }

  async function handleSave() {
    if (!selectedId) return;
    setSaving(true);
    try {
      await invoke("email_update_signature", {
        signatureId: selectedId,
        name: editName.trim() || "Untitled",
        bodyHtml: editHtml,
      });
      await loadData();
      setDirty(false);
    } catch (err) {
      console.error("[signatures] save failed:", err);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!selectedId) return;
    const confirmed = await confirm({
      title: "Delete signature?",
      description: `This will permanently delete "${selected?.name || "this signature"}" and remove it from any assigned accounts.`,
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (!confirmed) return;
    try {
      await invoke("email_delete_signature", { signatureId: selectedId });
      const sigs = await loadData();
      if (sigs.length > 0) {
        setSelectedId(sigs[0].id);
        setEditName(sigs[0].name);
        setEditHtml(sigs[0].bodyHtml);
      } else {
        setSelectedId(null);
        setEditName("");
        setEditHtml("");
      }
      setDirty(false);
    } catch {
      // ignore
    }
  }

  async function handleAssign(accountId: number, signatureId: string) {
    try {
      await invoke("email_assign_signature", {
        accountId,
        signatureId: signatureId === "none" ? null : Number(signatureId),
      });
      await loadData();
    } catch {
      // ignore
    }
  }

  function getAssignment(accountId: number): string {
    const a = assignments.find((x) => x.accountId === accountId);
    return a ? String(a.signatureId) : "none";
  }

  // Count how many accounts use this signature
  function getUsageCount(sigId: number): number {
    return assignments.filter((a) => a.signatureId === sigId).length;
  }

  // MultiSelect: which accounts are assigned to the currently selected signature
  const assignedAccountIds = useMemo(() => {
    if (!selectedId) return new Set<number>();
    return new Set(
      assignments.filter((a) => a.signatureId === selectedId).map((a) => a.accountId)
    );
  }, [assignments, selectedId]);

  const accountOptions = useMemo(
    () => accounts.map((acc) => ({ value: acc.id, label: acc.email })),
    [accounts]
  );

  async function handleAccountsChange(newSet: Set<number>) {
    if (!selectedId) return;
    try {
      for (const acc of accounts) {
        const wasAssigned = assignedAccountIds.has(acc.id);
        const isAssigned = newSet.has(acc.id);
        if (wasAssigned !== isAssigned) {
          await invoke("email_assign_signature", {
            accountId: acc.id,
            signatureId: isAssigned ? selectedId : null,
          });
        }
      }
      await loadData();
    } catch {
      // ignore
    }
  }

  return (
    <Modal open={open} onClose={onClose} maxWidth={936}>
      <Modal.Header>Signatures</Modal.Header>
      <Modal.Body className="!p-0">
        <div className="comp-signatures-modal flex" style={{ height: 572 }}>
          {/* ── Left column: signature list ── */}
          <div className="comp-signatures-modal__sidebar w-[200px] shrink-0 border-r border-border/30 flex flex-col">
            <div className="comp-signatures-modal__list flex-1 overflow-y-auto py-1">
              {signatures.map((sig) => {
                const isActive = sig.id === selectedId;
                const usageCount = getUsageCount(sig.id);
                return (
                  <button
                    key={sig.id}
                    onClick={() => setSelectedId(sig.id)}
                    className={`comp-signatures-modal__list-item w-full text-left px-3 py-2 ${
                      isActive
                        ? "bg-primary/[0.08] border-l-2 border-l-primary"
                        : "border-l-2 border-l-transparent hover:bg-foreground/[0.04]"
                    }`}
                  >
                    <div className={`comp-signatures-modal__list-name truncate ${isActive ? "font-medium text-foreground" : "text-foreground/80"}`}>
                      {sig.name}
                    </div>
                    {usageCount > 0 && (
                      <div className="comp-signatures-modal__list-usage text-muted-foreground mt-0.5">
                        {usageCount} {usageCount === 1 ? "account" : "accounts"}
                      </div>
                    )}
                  </button>
                );
              })}
              {signatures.length === 0 && (
                <div className="comp-signatures-modal__empty flex flex-col items-center justify-center py-8 px-4 text-center">
                  <FileSignature size={24} className="mb-2 text-muted-foreground" />
                  <p className="comp-signatures-modal__empty-text text-muted-foreground">No signatures yet</p>
                </div>
              )}
            </div>
            <div className="comp-signatures-modal__sidebar-footer border-t border-border/30 p-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleCreate}
                className="comp-signatures-modal__new w-full gap-1.5"
              >
                <Plus size={12} />
                New signature
              </Button>
            </div>
          </div>

          {/* ── Right column: editor ── */}
          <div className="comp-signatures-modal__editor flex-1 flex flex-col min-w-0">
            {selected ? (
              <div className="comp-signatures-modal__editor-content flex flex-col flex-1 min-h-0">
                {/* Name field */}
                <div className="comp-signatures-modal__name-section shrink-0 px-4 pt-3 pb-2">
                  <input
                    ref={nameInputRef}
                    type="text"
                    value={editName}
                    onChange={(e) => { setEditName(e.target.value); setDirty(true); }}
                    placeholder="Signature name"
                    className="comp-signatures-modal__name-input w-full font-medium bg-transparent outline-none border-b border-transparent focus:border-border/40 pb-1 placeholder:text-muted-foreground/70"
                    autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                  />
                </div>

                {/* Editor area */}
                <div className="comp-signatures-modal__body flex-1 min-h-0 px-4 pb-2">
                  <TipTapEditor
                    content={editHtml}
                    placeholder="Write your signature…"
                    onChange={(html) => { setEditHtml(html); setDirty(true); }}
                    className="comp-signatures-modal__tiptap border border-border/30 rounded-lg h-full"
                  />
                </div>

                {/* Account selector */}
                {accounts.length > 0 && (
                  <div className="comp-signatures-modal__accounts shrink-0 px-4 pb-2">
                    <MultiSelect<number>
                      className="comp-signatures-modal__accounts-select"
                      value={assignedAccountIds}
                      onValueChange={handleAccountsChange}
                      options={accountOptions}
                      placeholder="Assign to accounts…"
                      formatSummary={(n) => `${n} account${n > 1 ? "s" : ""}`}
                      size="sm"
                    />
                  </div>
                )}

                {/* Actions bar */}
                <div className="comp-signatures-modal__editor-actions shrink-0 flex items-center justify-between px-4 py-2.5 border-t border-border/20">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleDelete}
                    className="comp-signatures-modal__delete gap-1.5 text-red-400 hover:text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 size={11} />
                    Delete
                  </Button>
                  <Button
                    onClick={handleSave}
                    disabled={saving || !dirty}
                    size="sm"
                    className="comp-signatures-modal__save gap-1.5"
                  >
                    {saving && <Loader2 size={10} className="animate-spin" />}
                    {saving ? "Saving…" : "Save changes"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="comp-signatures-modal__no-selection flex flex-col items-center justify-center flex-1 gap-3">
                <div className="comp-signatures-modal__empty-icon w-12 h-12 rounded-xl bg-foreground/[0.03] border border-border/30 flex items-center justify-center">
                  <FileSignature size={20} className="text-muted-foreground" />
                </div>
                <div className="comp-signatures-modal__no-selection-text text-center">
                  <p className="comp-signatures-modal__no-selection-title text-foreground/70">
                    {signatures.length === 0
                      ? "Create your first signature"
                      : "Select a signature to edit"}
                  </p>
                  {signatures.length === 0 && (
                    <p className="comp-signatures-modal__no-selection-hint text-muted-foreground mt-1">
                      Signatures are appended to outgoing emails
                    </p>
                  )}
                </div>
                {signatures.length === 0 && (
                  <Button
                    onClick={handleCreate}
                    size="sm"
                    className="comp-signatures-modal__empty-create gap-1.5 mt-1"
                  >
                    <Plus size={12} />
                    New signature
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </Modal.Body>
    </Modal>
  );
}

// ── Page ────────────────────────────────────────────────────────

interface EmailPatch {
  type: string;
  accountId?: number;
  data?: { account_id: number; mailbox_id: number; phase: string; total: number; fetched: number; percent: number };
}

export default function MessagesPreferences() {
  const setSyncProgress = useSetAtom(syncProgressAtom);
  useEffect(() => {
    const subscription = listen<EmailPatch>("email-patch", ({ payload }) => {
      if (payload.type === "EmailAccountsChanged") {
        void useEmailStore.getState().loadAccounts().catch(() => {});
      }
      if (payload.type === "EmailMailboxesChanged" && payload.accountId) {
        void useEmailStore.getState().loadMailboxes(payload.accountId).catch(() => {});
      }
      if (payload.type === "SyncProgress" && payload.data) {
        const { account_id, mailbox_id, phase, total, fetched, percent } = payload.data;
        setSyncProgress((previous) => ({
          ...previous,
          [account_id]: { accountId: account_id, mailboxId: mailbox_id, phase, total, fetched, percent },
        }));
      }
    });
    return () => { void subscription.then((unsubscribe) => unsubscribe()).catch(() => {}); };
  }, [setSyncProgress]);
  const accounts = useEmailStore((s) => s.accounts);
  const loading = useEmailStore((s) => s.loading);
  const loadAccounts = useEmailStore((s) => s.loadAccounts);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [signaturesOpen, setSignaturesOpen] = useState(false);
  const [signaturesInitialId, setSignaturesInitialId] = useState<number | null>(null);
  const [signaturesCreateOnOpen, setSignaturesCreateOnOpen] = useState(false);
  const [pageSignatures, setPageSignatures] = useState<SignatureRow[]>([]);
  const [pageAssignments, setPageAssignments] = useState<AccountSignatureRow[]>([]);
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => {
    return uiStore.get("app_prefs", "rp:emailNotifications") !== "0";
  });
  const [syncEnabled, setSyncEnabled] = useState(() => {
    return uiStore.get("app_prefs", "rp:emailSyncPaused") !== "true";
  });
  // Off by default — permanent deletion is opt-in.
  const [deleteEnabled, setDeleteEnabled] = useState(() => {
    return uiStore.get("app_prefs", "rp:emailEnableDelete") === "1";
  });

  useEffect(() => {
    loadAccounts().catch(() => {});
  }, []);

  // Sync stored pause preference to backend on mount
  useEffect(() => {
    const paused = uiStore.get("app_prefs", "rp:emailSyncPaused") === "true";
    void invoke("email_set_sync_paused", { paused }).catch(() => {});
  }, []);

  const loadPageSignatures = useCallback(async () => {
    try {
      const [sigs, assigns] = await Promise.all([
        invoke<SignatureRow[]>("email_list_signatures"),
        invoke<AccountSignatureRow[]>("email_get_account_signatures"),
      ]);
      setPageSignatures(sigs);
      setPageAssignments(assigns);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (accounts.length > 0) {
      loadPageSignatures();
    }
  }, [accounts, loadPageSignatures]);

  const handleSyncToggle = useCallback(async (enabled: boolean) => {
    setSyncEnabled(enabled);
    uiStore.set("app_prefs", "rp:emailSyncPaused", enabled ? "false" : "true");
    await invoke("email_set_sync_paused", { paused: !enabled });
  }, []);

  const isLoading = loading["accounts"];

  return (
    <SettingsPanel
      className="page-messages-settings"
      title="Messages"
      description="Each Email Applet holds one account. Choose how mail syncs and notifies."
      icon={<Mail size={18} />}
    >
      <SettingsSection
        title="Email accounts"
        className="comp-messages-settings__accounts"
      >
        {isLoading ? (
          <div className="comp-messages-settings__accounts-loading flex items-center gap-2 px-4 py-4 opacity-70">
            <Loader2 size={12} className="animate-spin" />
            <span>Loading…</span>
          </div>
        ) : accounts.length === 0 ? (
          <div className="comp-messages-settings__accounts-empty px-4 py-4 opacity-70">
            No email accounts connected. Add an Email Applet to a project to connect one.
          </div>
        ) : (
          <div className="comp-messages-settings__accounts-list flex flex-col">
            {accounts.map((account, i) => (
              <AccountRow
                key={account.id}
                account={account}
                onEdit={() => setEditingAccount(account)}
                isLast={i === accounts.length - 1}
              />
            ))}
          </div>
        )}
      </SettingsSection>

      {accounts.length > 0 && (
        <SettingsSection
          title="Signatures"
          className="comp-messages-settings__signatures"
          headerRight={
            <Button
              size="sm"
              onClick={() => {
                setSignaturesCreateOnOpen(true);
                setSignaturesInitialId(null);
                setSignaturesOpen(true);
              }}
              className="comp-messages-settings__add-sig-btn gap-1.5"
            >
              <Plus size={12} />
              Add signature
            </Button>
          }
        >
          {accounts.map((acc, i) => {
            const assignment = pageAssignments.find((a) => a.accountId === acc.id);
            const sigId = assignment ? String(assignment.signatureId) : "none";
            return (
              <div
                key={acc.id}
                className={`comp-messages-settings__sig-row flex items-center justify-between px-4 py-3 ${
                  i < accounts.length - 1 ? "border-b border-border/40" : ""
                }`}
              >
                <div className="comp-messages-settings__sig-row-email flex items-center gap-2 min-w-0 flex-1 mr-4">
                  <Mail size={14} className="comp-messages-settings__sig-row-icon shrink-0 opacity-70" />
                  <span className="comp-messages-settings__sig-row-email-text truncate">{acc.email}</span>
                </div>
                <div className="comp-messages-settings__sig-row-controls flex items-center gap-2 shrink-0">
                  <Select
                    value={sigId}
                    onValueChange={async (val) => {
                      try {
                        await invoke("email_assign_signature", {
                          accountId: acc.id,
                          signatureId: val === "none" ? null : Number(val),
                        });
                        await loadPageSignatures();
                      } catch {}
                    }}
                  >
                    <SelectTrigger className="comp-messages-settings__sig-select w-[160px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {pageSignatures.map((sig) => (
                        <SelectItem key={sig.id} value={String(sig.id)}>
                          {sig.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {sigId !== "none" && (
                    <button
                      onClick={() => {
                        setSignaturesCreateOnOpen(false);
                        setSignaturesInitialId(Number(sigId));
                        setSignaturesOpen(true);
                      }}
                      className="comp-messages-settings__sig-edit shrink-0 h-6 w-6 flex items-center justify-center rounded hover:bg-foreground/5"
                      title="Edit signature"
                    >
                      <Pencil size={12} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </SettingsSection>
      )}

      <SettingsSection title="Email shortcuts" className="comp-messages-settings__shortcuts">
        <div className="comp-messages-settings__shortcuts-action px-4 py-3">
          <button
            onClick={() => setShortcutsOpen(true)}
            className="comp-messages-settings__shortcuts-btn flex items-center gap-2 px-3 py-1.5 rounded-md border border-border/40 hover:bg-foreground/5"
          >
            <Keyboard size={14} className="comp-messages-settings__shortcuts-icon opacity-70" />
            Edit shortcuts
          </button>
        </div>
      </SettingsSection>

      <SettingsSection title="Sync" className="comp-messages-settings__sync">
        <div className="comp-messages-settings__sync-toggle flex items-center justify-between px-4 py-3">
          <div className="comp-messages-settings__sync-toggle-info flex items-center gap-3">
            <RefreshCw size={14} className="comp-messages-settings__sync-toggle-icon shrink-0 opacity-70" />
            <div className="comp-messages-settings__sync-toggle-text">
              <div className="comp-messages-settings__sync-toggle-label font-medium">
                Background email sync
              </div>
              <div className="comp-messages-settings__sync-toggle-desc text-muted-foreground">
                Automatically check for new emails
              </div>
            </div>
          </div>
          <Switch
            className="comp-messages-settings__sync-switch"
            checked={syncEnabled}
            onCheckedChange={handleSyncToggle}
          />
        </div>
      </SettingsSection>

      <SettingsSection title="Notifications" className="comp-messages-settings__notifications-section">
        <div className="comp-messages-settings__notifications flex items-center justify-between px-4 py-3">
          <div className="comp-messages-settings__notifications-info flex items-center gap-3">
            <Bell size={14} className="comp-messages-settings__notifications-icon shrink-0 opacity-70" />
            <div className="comp-messages-settings__notifications-text">
              <div className="comp-messages-settings__notifications-label font-medium">
                Desktop notifications
              </div>
              <div className="comp-messages-settings__notifications-desc text-muted-foreground">
                Show notifications when new emails arrive
              </div>
            </div>
          </div>
          <Switch
            className="comp-messages-settings__notifications-switch"
            checked={notificationsEnabled}
            onCheckedChange={(next) => {
              setNotificationsEnabled(next);
              uiStore.set("app_prefs", "rp:emailNotifications", next ? "1" : "0");
            }}
          />
        </div>
      </SettingsSection>

      {accounts.length > 0 && (
        <SettingsSection title="Sync status" className="comp-messages-settings__sync-status">
          <div className="comp-messages-settings__sync-status-list flex flex-col divide-y divide-border/20">
            {accounts.map((account) => (
              <AccountSyncStatus key={account.id} account={account} />
            ))}
          </div>
        </SettingsSection>
      )}

      <SettingsSection title="Deleting" className="comp-messages-settings__deleting">
        <div className="comp-messages-settings__delete-toggle flex items-center justify-between px-4 py-3">
          <div className="comp-messages-settings__delete-toggle-info flex items-center gap-3">
            <Trash2 size={14} className="comp-messages-settings__delete-toggle-icon shrink-0 opacity-70" />
            <div className="comp-messages-settings__delete-toggle-text">
              <div className="comp-messages-settings__delete-toggle-label font-medium">
                Enable delete
              </div>
              <div className="comp-messages-settings__delete-toggle-desc text-muted-foreground">
                Show a Delete action when you right-click an email. Deletion is permanent and cannot be undone.
              </div>
            </div>
          </div>
          <Switch
            className="comp-messages-settings__delete-switch"
            checked={deleteEnabled}
            onCheckedChange={(next) => {
              setDeleteEnabled(next);
              uiStore.set("app_prefs", "rp:emailEnableDelete", next ? "1" : "0");
            }}
          />
        </div>
      </SettingsSection>

      {editingAccount && (
        <EditAccountModal
          open={!!editingAccount}
          onClose={() => setEditingAccount(null)}
          account={editingAccount}
        />
      )}


      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <SignaturesModal
        open={signaturesOpen}
        onClose={() => {
          setSignaturesOpen(false);
          setSignaturesCreateOnOpen(false);
          setSignaturesInitialId(null);
          loadPageSignatures();
        }}
        accounts={accounts}
        initialSignatureId={signaturesInitialId}
        createOnOpen={signaturesCreateOnOpen}
      />
    </SettingsPanel>
  );
}
