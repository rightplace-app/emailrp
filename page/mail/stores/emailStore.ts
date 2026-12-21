import { create } from "zustand";
import { emailCtx, invoke } from "../lib/host";

// Email backend generalization: read calls route through the
// `@rightplace/email.<verb>` applet methods (which compose email_db_query)
// via the shared host→method bridge. See lib/emailMethods.ts.
import { callEmail } from "../lib/emailMethods";

// ── Types ──────────────────────────────────────────────────────────

export interface Account {
  id: number;
  email: string;
  displayName: string | null;
  provider: string;
  authMethod: string;
  isActive: boolean;
  authStatus: string;
  createdAt: string;
  updatedAt: string;
}

export interface Mailbox {
  id: number;
  accountId: number;
  name: string;
  path: string;
  delimiter: string;
  role: string | null;
  totalMessages: number;
  unseenCount: number;
  uidvalidity: number | null;
  lastUid: number | null;
  modseq: number | null;
  isSubscribed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: number;
  accountId: number;
  threadId: number | null;
  messageId: string | null;
  inReplyTo: string | null;
  references: string | null;
  subject: string | null;
  fromAddress: string | null;
  fromName: string | null;
  toAddresses: string | null;
  ccAddresses: string | null;
  bccAddresses: string | null;
  replyTo: string | null;
  date: string | null;
  snippet: string | null;
  hasAttachments: boolean;
  bodyFetched: boolean;
  isSeen: boolean;
  rawSize: number | null;
  gmailMessageId: string | null;
  gmailThreadId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AttachmentPart {
  partSpec: string;
  filename: string | null;
  mimeType: string;
  contentId: string | null;
  size: number;
  isInline: boolean;
  downloaded: boolean;
  attachmentId: number | null;
  offlinePinned: boolean;
}

export interface Thread {
  id: number;
  mailboxId: number;
  subject: string;
  msgCount: number;
  latestDate: string;
  snippet: string | null;
  hasUnread: boolean;
  isFlagged: boolean;
  fromName: string | null;
  fromAddress: string | null;
  snippetStale: boolean;
  hasAttachments: boolean;
}

export interface ThreadListPage {
  threads: Thread[];
  nextCursor: string | null;
}

/**
 * `@rightplace/email.list` returned a bare Thread[] before keyset pagination.
 * Core UI and applet bundles update independently, so accept that known shape
 * rather than silently rendering an older sidecar as an empty Inbox.
 */
type LegacyThreadList = Thread[];

function isThreadListPage(value: unknown): value is ThreadListPage {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const page = value as Record<string, unknown>;
  return Array.isArray(page.threads) && (page.nextCursor === null || typeof page.nextCursor === "string");
}

export function normalizeThreadListPage(value: unknown): ThreadListPage {
  if (Array.isArray(value)) return { threads: value as LegacyThreadList, nextCursor: null };
  if (isThreadListPage(value)) return value;
  throw new Error("Email list returned an incompatible response. Please update Core Applets and try again.");
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return "Unable to load this mailbox. Try again.";
}

export interface Draft {
  id: number;
  accountId: number;
  identityId: number | null;
  inReplyToMessageId: number | null;
  subject: string | null;
  toAddresses: string | null;
  ccAddresses: string | null;
  bccAddresses: string | null;
  bodyText: string | null;
  bodyHtml: string | null;
  isReply: boolean;
  isForward: boolean;
  imapUid: number | null;
  imapMailboxId: number | null;
  revision: number;
  remoteSyncState: 'pending' | 'syncing' | 'synced' | 'failed';
  remoteSyncAttempts: number;
  remoteSyncErrorKind: string | null;
  remoteSyncNextRetryAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Contact {
  id: number;
  accountId: number;
  email: string;
  name: string | null;
  frequency: number;
  lastSeen: string;
  createdAt: string;
}

export interface Tag {
  id: number;
  accountId: number;
  name: string;
  color: string | null;
  createdAt: string;
}

export interface Attachment {
  id: number;
  messageId: number;
  filename: string | null;
  mimeType: string;
  size: number;
  contentId: string | null;
  isInline: boolean;
  blobSha256: string | null;
  createdAt: string;
}

export interface MessageBody {
  messageId: number;
  bodyText: string | null;
  bodyHtml: string | null;
  rawHeaders: string | null;
}

export interface EmailView {
  id: number;
  name: string;
  filterJson: string | null;
  sortJson: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AddAccountInput {
  email: string;
  displayName?: string;
  provider: string;
  authMethod: string;
  imapHost: string;
  imapPort: number;
  imapSecurity: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: string;
  username: string;
  password: string;
}

export interface SendEmailInput {
  accountId: number;
  identityId?: number;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  bodyText?: string;
  bodyHtml?: string;
  inReplyTo?: number;
  attachmentIds?: number[];
}

// ── Store ──────────────────────────────────────────────────────────

interface EmailStore {
  // State
  dbOpen: boolean;
  accounts: Account[];
  mailboxes: Record<number, Mailbox[]>; // accountId → mailboxes
  messages: Record<number, Message[]>; // mailboxId → messages
  threads: Record<number, Thread[]>; // mailboxId → threads
  threadNextCursor: Record<number, string | null>;
  threadErrors: Record<number, string | undefined>;
  threadCacheGeneration: number;
  loading: Record<string, boolean>;
  /** Last failure of fetching an account's mailbox list, by account id (cleared on success). */
  syncErrors: Record<number, string>;

  // Database
  openDb: (dbKey: string) => Promise<void>;
  closeDb: () => Promise<void>;

  // Accounts
  addAccount: (input: AddAccountInput) => Promise<Account>;
  removeAccount: (accountId: number) => Promise<void>;
  purgeAccount: (accountId: number) => Promise<{
    rows_deleted: number;
    mailbox_ids?: number[];
  }>;
  loadAccounts: () => Promise<void>;
  setAccountAuthStatus: (accountId: number, authStatus: string) => void;

  // Mailboxes
  loadMailboxes: (accountId: number) => Promise<void>;
  syncMailboxList: (accountId: number) => Promise<void>;

  // Messages
  loadMessages: (mailboxId: number, limit?: number, offset?: number) => Promise<void>;
  getMessage: (messageId: number) => Promise<Message | null>;
  fetchBody: (messageId: number, mailboxId: number, uid: number) => Promise<Message>;
  setFlags: (messageIds: number[], mailboxId: number, flags: { isSeen?: boolean; isFlagged?: boolean }) => Promise<void>;
  moveMessages: (messageIds: number[], fromMailboxId: number, toMailboxId: number) => Promise<void>;
  archiveMessages: (messageIds: number[], mailboxId: number) => Promise<void>;
  deleteMessages: (messageIds: number[], mailboxId: number) => Promise<void>;
  getMessageBody: (messageId: number) => Promise<MessageBody | null>;
  getAttachments: (messageId: number) => Promise<Attachment[]>;
  listAttachmentParts: (messageId: number) => Promise<AttachmentPart[]>;
  fetchAttachment: (messageId: number, partSpec: string, mailboxId?: number, uid?: number) => Promise<Attachment>;
  setOfflineCachePin: (messageId: number, pinned: boolean) => Promise<void>;
  saveAttachmentToDisk: (attachmentId: number, defaultFileName: string) => Promise<void>;
  searchMessages: (accountId: number, query: string, mailboxId?: number) => Promise<Message[]>;

  // Threads
  loadThreads: (
    mailboxId: number,
    limit?: number,
    cursor?: string,
    options?: { force?: boolean },
  ) => Promise<void>;
  loadMoreThreads: (mailboxId: number, limit?: number) => Promise<void>;
  /** Load the list preview of threads whose latest message has no body yet:
   *  downloads that message's readable body (as opening it would; the server's
   *  read flag is unchanged) and puts its excerpt on the thread row. One
   *  message at a time, so an explicit open always has a free body fetch. */
  prefetchSnippets: (
    mailboxId: number,
    threadIds: number[],
    onSnippet?: (threadId: number, snippet: string) => void,
  ) => Promise<void>;
  /** Active smart-category filter (Spark-style). Applied to every thread load
   *  so background sync reloads stay filtered. "all" = no filter. */
  categoryFilter: "all" | "person" | "notification" | "newsletter";
  setCategoryFilter: (
    category: "all" | "person" | "notification" | "newsletter",
  ) => Promise<void>;
  searchProjectEmail: (params: {
    mailboxIds: number[];
    keywords?: string[];
    senders?: string[];
    recipients?: string[];
    dateFrom?: string | null;
    dateTo?: string | null;
    hasAttachment?: boolean;
    limit?: number;
    offset?: number;
  }) => Promise<Thread[]>;

  // Sync
  startSync: (accountId: number) => Promise<void>;
  stopSync: (accountId: number) => Promise<void>;

  // Send
  sendEmail: (input: SendEmailInput) => Promise<void>;
  saveDraft: (input: any) => Promise<Draft>;
  loadDrafts: (accountId: number) => Promise<Draft[]>;
  deleteDraft: (draftId: number) => Promise<void>;

  // Services
  startServices: () => Promise<void>;

  // Contacts & Tags
  loadContacts: (accountId: number, query?: string) => Promise<Contact[]>;
  loadTags: (accountId: number) => Promise<Tag[]>;
  createTag: (accountId: number, name: string, color?: string | null) => Promise<Tag>;
  tagMessages: (messageIds: number[], tagId: number) => Promise<void>;
  untagMessages: (messageIds: number[], tagId: number) => Promise<void>;
  /** Tag ids per message id, for the given messages. */
  tagsForMessages: (messageIds: number[]) => Promise<Record<number, Tag[]>>;

  // Views
  loadViews: () => Promise<EmailView[]>;
  saveView: (name: string, filterJson?: string, sortJson?: string) => Promise<EmailView>;
  deleteView: (viewId: number) => Promise<void>;

  // Internal
  _setLoading: (key: string, loading: boolean) => void;
}

let _loadAccountsPromise: Promise<void> | null = null;

// Dedup map: coalesce rapid loadThreads calls for the same mailbox into one request
const _threadInflight = new Map<string, Promise<ThreadListPage>>();
const _threadHeadEpoch = new Map<number, number>();
const _threadLoadCount = new Map<number, number>();

function beginThreadLoad(mailboxId: number) {
  _threadLoadCount.set(mailboxId, (_threadLoadCount.get(mailboxId) ?? 0) + 1);
}

function finishThreadLoad(mailboxId: number) {
  const remaining = Math.max(0, (_threadLoadCount.get(mailboxId) ?? 1) - 1);
  if (remaining === 0) _threadLoadCount.delete(mailboxId);
  else _threadLoadCount.set(mailboxId, remaining);
  return remaining;
}

export const useEmailStore = create<EmailStore>((set, get) => ({
  dbOpen: false,
  accounts: [],
  mailboxes: {},
  messages: {},
  threads: {},
  threadNextCursor: {},
  threadErrors: {},
  threadCacheGeneration: 0,
  loading: {},
  syncErrors: {},
  categoryFilter: "all",

  // ── Database ─────────────────────────────────────────────────────

  openDb: async (dbKey) => {
    await invoke("email_open_db", { dbKey });
    set({ dbOpen: true });
  },

  closeDb: async () => {
    await invoke("email_close_db");
    set((s) => ({
      dbOpen: false,
      accounts: [],
      mailboxes: {},
      messages: {},
      threads: {},
      threadNextCursor: {},
      threadErrors: {},
      threadCacheGeneration: s.threadCacheGeneration + 1,
    }));
  },

  // ── Accounts ─────────────────────────────────────────────────────

  addAccount: async (input) => {
    const account = await invoke<Account>("email_add_account", { input });
    // Re-adding an existing address adopts the row backend-side; replace
    // the entry instead of appending a duplicate.
    set((s) => ({
      accounts: s.accounts.some((a) => a.id === account.id)
        ? s.accounts.map((a) => (a.id === account.id ? account : a))
        : [...s.accounts, account],
    }));
    return account;
  },

  removeAccount: async (accountId) => {
    await invoke("email_remove_account", { accountId });
    set((s) => ({
      accounts: s.accounts.filter((a) => a.id !== accountId),
      mailboxes: Object.fromEntries(
        Object.entries(s.mailboxes).filter(([k]) => Number(k) !== accountId)
      ),
    }));
  },

  purgeAccount: async (accountId) => {
    const result = await invoke<{
      rows_deleted: number;
      mailbox_ids?: number[];
    }>("email_purge_account", { accountId });
    // Clear every cache keyed by the purged account's mailbox IDs. Leaving
    // thread pages behind causes an empty, newly-synced account to render
    // deleted email until its next list request completes.
    set((s) => {
      const purgedMailboxIds = new Set([
        ...(result.mailbox_ids ?? []),
        ...(s.mailboxes[accountId] ?? []).map((mailbox) => mailbox.id),
      ]);
      const withoutPurgedMailboxes = <T>(cache: Record<number, T>) =>
        Object.fromEntries(
          Object.entries(cache).filter(([mailboxId]) => !purgedMailboxIds.has(Number(mailboxId))),
        ) as Record<number, T>;
      return {
        mailboxes: Object.fromEntries(
          Object.entries(s.mailboxes).filter(([key]) => Number(key) !== accountId),
        ),
        messages: withoutPurgedMailboxes(s.messages),
        threads: withoutPurgedMailboxes(s.threads),
        threadNextCursor: withoutPurgedMailboxes(s.threadNextCursor),
        threadErrors: withoutPurgedMailboxes(s.threadErrors),
        threadCacheGeneration: s.threadCacheGeneration + 1,
      };
    });
    return result;
  },

  loadAccounts: async () => {
    if (_loadAccountsPromise) return _loadAccountsPromise;
    get()._setLoading("accounts", true);
    // The read path routes through the bundle sidecar
    // (`@rightplace/email.listAccounts` via cmd_method_invoke_devtool). On a cold
    // boot the sidecar + its CallRegistry method registration can lag the first
    // MessagesView mount, so the invoke rejects with a transient "method not
    // ready / not found" error. Previously that left `accounts: []` with
    // `loading=false`, which renders the "Connect your email accounts" onboarding
    // until the user switched tabs (remount → refetch once the sidecar was up).
    // Retry with backoff so accounts populate automatically; `loading` stays true
    // across retries so the gate shows the loading state, not onboarding. A
    // genuine empty mailbox RESOLVES with [] (no retry) and still shows onboarding.
    _loadAccountsPromise = (async () => {
      const backoffsMs = [150, 300, 600, 1000, 1500, 2000];
      let lastErr: unknown;
      for (let attempt = 0; attempt <= backoffsMs.length; attempt++) {
        try {
          // The settings page is no Email Applet: it shows every account.
          const accounts = await callEmail<Account[]>(emailCtx().resourceId ? "listAccounts" : "listDeviceAccounts");
          set({ accounts });
          return;
        } catch (e) {
          lastErr = e;
          if (attempt < backoffsMs.length) {
            await new Promise((r) => setTimeout(r, backoffsMs[attempt]));
          }
        }
      }
      console.error("[emailStore] loadAccounts failed after retries:", lastErr);
      throw lastErr;
    })().finally(() => {
      get()._setLoading("accounts", false);
      _loadAccountsPromise = null;
    });
    return _loadAccountsPromise;
  },

  setAccountAuthStatus: (accountId, authStatus) => {
    set((s) => ({
      accounts: s.accounts.map((a) =>
        a.id === accountId ? { ...a, authStatus } : a,
      ),
    }));
  },

  // ── Mailboxes ────────────────────────────────────────────────────

  loadMailboxes: async (accountId) => {
    get()._setLoading(`mailboxes_${accountId}`, true);
    try {
      const list = await callEmail<Mailbox[]>("listMailboxes", { accountId });
      set((s) => ({ mailboxes: { ...s.mailboxes, [accountId]: list } }));
    } finally {
      get()._setLoading(`mailboxes_${accountId}`, false);
    }
  },

  syncMailboxList: async (accountId) => {
    get()._setLoading(`sync_mailboxes_${accountId}`, true);
    try {
      const list = await invoke<Mailbox[]>("email_sync_mailbox_list", { accountId });
      set((s) => {
        const { [accountId]: _cleared, ...syncErrors } = s.syncErrors;
        return { mailboxes: { ...s.mailboxes, [accountId]: list }, syncErrors };
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set((s) => ({ syncErrors: { ...s.syncErrors, [accountId]: message } }));
      throw err;
    } finally {
      get()._setLoading(`sync_mailboxes_${accountId}`, false);
    }
  },

  // ── Messages ─────────────────────────────────────────────────────

  loadMessages: async (mailboxId, limit = 50, offset = 0) => {
    get()._setLoading(`messages_${mailboxId}`, true);
    try {
      // Applet method takes FLAT params (not { params: {...} } like the cmd).
      const list = await callEmail<Message[]>("listMessages", { mailboxId, limit, offset });
      set((s) => ({
        messages: offset > 0
          ? { ...s.messages, [mailboxId]: [...(s.messages[mailboxId] || []), ...list] }
          // Fresh load: evict other mailbox data to prevent unbounded growth
          : { [mailboxId]: list },
      }));
    } finally {
      get()._setLoading(`messages_${mailboxId}`, false);
    }
  },

  getMessage: async (messageId) => {
    return callEmail<Message | null>("get", { messageId });
  },

  fetchBody: async (messageId, mailboxId, uid) => {
    return invoke<Message>("email_fetch_body", { messageId, mailboxId, uid });
  },

  setFlags: async (messageIds, mailboxId, flags) => {
    await invoke("email_set_flags", {
      input: { messageIds, mailboxId, isSeen: flags.isSeen, isFlagged: flags.isFlagged },
    });
  },

  moveMessages: async (messageIds, fromMailboxId, toMailboxId) => {
    await invoke("email_move_messages", {
      input: { messageIds, fromMailboxId, toMailboxId },
    });
  },

  archiveMessages: async (messageIds, mailboxId) => {
    await invoke("email_archive_messages", { messageIds, mailboxId });
  },

  deleteMessages: async (messageIds, mailboxId) => {
    await invoke("email_delete_messages", { messageIds, mailboxId });
  },

  getMessageBody: async (messageId) => {
    return callEmail<MessageBody | null>("getBody", { messageId });
  },

  getAttachments: async (messageId) => {
    return callEmail<Attachment[]>("getAttachments", { messageId });
  },

  listAttachmentParts: async (messageId) => {
    return callEmail<AttachmentPart[]>("listAttachmentParts", { messageId });
  },

  fetchAttachment: async (messageId, partSpec, mailboxId = 0, uid = 0) => {
    return callEmail<Attachment>("fetchAttachment", { messageId, partSpec, mailboxId, uid });
  },

  setOfflineCachePin: async (messageId, pinned) => {
    await callEmail("setOfflineCachePin", { messageId, pinned });
  },

  saveAttachmentToDisk: async (attachmentId, defaultFileName) => {
    // Core shows the save dialog (the lowest class names no path).
    await invoke("email_save_attachment_to_disk", { attachmentId, defaultFileName });
  },

  searchMessages: async (accountId, query, mailboxId) => {
    return callEmail<Message[]>("search", { accountId, query, mailboxId });
  },

  // ── Threads ──────────────────────────────────────────────────────

  loadThreads: async (mailboxId, limit = 50, cursor, options = {}) => {
    // The cursor is bound by the applet to this mailbox + smart-category
    // fingerprint. A head refresh deliberately invalidates any cached tail;
    // continuing from a tail computed before incoming mail would be unsafe.
    const category = get().categoryFilter;
    const cacheGeneration = get().threadCacheGeneration;
    const previousHeadEpoch = _threadHeadEpoch.get(mailboxId) ?? 0;
    const headEpoch = cursor ? previousHeadEpoch : previousHeadEpoch + 1;
    const key = `${mailboxId}:${limit}:${cursor ?? "head"}:${category}${options.force ? `:force:${headEpoch}` : ""}`;
    const inflight = _threadInflight.get(key);
    if (inflight) { await inflight; return; }

    if (!cursor) _threadHeadEpoch.set(mailboxId, headEpoch);
    beginThreadLoad(mailboxId);
    get()._setLoading(`threads_${mailboxId}`, true);
    set((s) => ({ threadErrors: { ...s.threadErrors, [mailboxId]: undefined } }));

    const params: Record<string, unknown> = { mailboxId, limit };
    if (category !== "all") params.category = category;
    if (cursor) params.cursor = cursor;
    const promise = callEmail<ThreadListPage | LegacyThreadList>("list", params)
      .then(normalizeThreadListPage)
      .finally(() => _threadInflight.delete(key));
    _threadInflight.set(key, promise);
    try {
      const page = await promise;
      set((s) => {
        if (s.threadCacheGeneration !== cacheGeneration || get().categoryFilter !== category) return {};
        if (!cursor) {
          if (_threadHeadEpoch.get(mailboxId) !== headEpoch) return {};
          return {
            threads: { ...s.threads, [mailboxId]: page.threads },
            threadNextCursor: { ...s.threadNextCursor, [mailboxId]: page.nextCursor },
          };
        }

        // A sync can move an existing thread into the first page after the next
        // page cursor was issued. Preserve the stable list and only append IDs
        // not already mounted, so the virtualizer never receives duplicate keys.
        // If a newer head request or cursor replaced this tail, discard it.
        if (_threadHeadEpoch.get(mailboxId) !== headEpoch || s.threadNextCursor[mailboxId] !== cursor) {
          return {};
        }
        const existing = s.threads[mailboxId] || [];
        const existingIds = new Set(existing.map((thread) => thread.id));
        const appended = page.threads.filter((thread) => !existingIds.has(thread.id));
        return {
          threads: { ...s.threads, [mailboxId]: appended.length ? [...existing, ...appended] : existing },
          threadNextCursor: { ...s.threadNextCursor, [mailboxId]: page.nextCursor },
        };
      });
    } catch (error) {
      if (get().threadCacheGeneration === cacheGeneration && get().categoryFilter === category) {
        set((s) => ({ threadErrors: { ...s.threadErrors, [mailboxId]: errorMessage(error) } }));
      }
      throw error;
    } finally {
      if (finishThreadLoad(mailboxId) === 0) get()._setLoading(`threads_${mailboxId}`, false);
    }
  },

  prefetchSnippets: async (mailboxId, threadIds, onSnippet) => {
    for (const threadId of threadIds) {
      const messages = await callEmail<Message[]>("listMessages", { mailboxId, threadId, limit: 200 });
      const latest = messages.reduce<Message | null>(
        (best, m) => (best == null || (m.date ?? "") > (best.date ?? "") ? m : best),
        null,
      );
      if (!latest || latest.bodyFetched) continue;
      try {
        await get().fetchBody(latest.id, mailboxId, 0);
      } catch (err) {
        console.warn("[email] preview body fetch failed for message", latest.id, err);
        continue;
      }
      const updated = await get().getMessage(latest.id);
      if (!updated?.snippet) continue;
      onSnippet?.(threadId, updated.snippet);
      set((s) => {
        const existing = s.threads[mailboxId];
        if (!existing) return s;
        return {
          threads: {
            ...s.threads,
            [mailboxId]: existing.map((t) =>
              t.id === threadId ? { ...t, snippet: updated.snippet, snippetStale: false } : t,
            ),
          },
        };
      });
    }
  },

  loadMoreThreads: async (mailboxId, limit = 50) => {
    const cursor = get().threadNextCursor[mailboxId];
    if (!cursor) return;
    await get().loadThreads(mailboxId, limit, cursor);
  },

  searchProjectEmail: async (params) => {
    const threads = await invoke<Thread[]>("email_search_project_email", { params });
    return threads;
  },

  // ── Sync ─────────────────────────────────────────────────────────

  startSync: async (accountId) => {
    await invoke("email_start_sync", { accountId });
  },

  stopSync: async (accountId) => {
    await invoke("email_stop_sync", { accountId });
  },

  // ── Send ─────────────────────────────────────────────────────────

  sendEmail: async (input) => {
    await invoke("email_send", { input });
  },

  saveDraft: async (input) => {
    return invoke<Draft>("email_save_draft", { input });
  },

  loadDrafts: async (accountId) => {
    return callEmail<Draft[]>("listDrafts", { accountId });
  },

  deleteDraft: async (draftId) => {
    await invoke("email_delete_draft", { draftId });
  },

  // ── Services ─────────────────────────────────────────────────────

  startServices: async () => {
    await invoke("email_start_services");
  },

  // ── Contacts & Tags ──────────────────────────────────────────────

  loadContacts: async (accountId, query) => {
    return callEmail<Contact[]>("listContacts", { accountId, query: query ?? undefined });
  },

  loadTags: async (accountId) => {
    return invoke<Tag[]>("email_list_tags", { accountId });
  },

  createTag: async (accountId, name, color = null) => {
    return callEmail<Tag>("createTag", { input: { accountId, name, color } });
  },

  tagMessages: async (messageIds, tagId) => {
    await callEmail("tagMessages", { input: { messageIds, tagId } });
  },

  untagMessages: async (messageIds, tagId) => {
    await callEmail("untagMessages", { input: { messageIds, tagId } });
  },

  tagsForMessages: async (messageIds) => {
    if (messageIds.length === 0) return {};
    const rows = await callEmail<Array<{ messageId: number } & Tag>>("tagsForMessages", {
      messageIds,
    });
    const out: Record<number, Tag[]> = {};
    for (const r of rows) {
      const { messageId, ...tag } = r;
      (out[messageId] ??= []).push(tag as Tag);
    }
    return out;
  },

  setCategoryFilter: async (category) => {
    if (get().categoryFilter === category) return;
    set((s) => ({ categoryFilter: category, threadCacheGeneration: s.threadCacheGeneration + 1 }));
    // Re-fetch the visible mailbox under the new filter. The caller (UI) knows
    // the selected mailbox; we clear all cached threads so a stale unfiltered
    // list can't show through, then the list effect reloads.
    set({ threads: {}, threadNextCursor: {}, threadErrors: {} });
  },

  // ── Views ────────────────────────────────────────────────────────

  loadViews: async () => {
    return invoke<EmailView[]>("email_list_views");
  },

  saveView: async (name, filterJson, sortJson) => {
    return invoke<EmailView>("email_save_view", { name, filterJson, sortJson });
  },

  deleteView: async (viewId) => {
    await invoke("email_delete_view", { viewId });
  },

  // ── Internal ─────────────────────────────────────────────────────

  _setLoading: (key, loading) => {
    set((s) => ({ loading: { ...s.loading, [key]: loading } }));
  },
}));
