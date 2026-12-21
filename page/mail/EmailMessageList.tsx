import { useEffect, useRef, useCallback, useState } from "react";
import { useVirtualList as useVirtualizer } from "./hooks/useVirtualList";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { invoke } from "./lib/host";
import { callEmail } from "./lib/emailMethods";
import { ctxAttrs } from "./lib/contextAnchor";
import { inertHtmlText } from "./lib/inertHtml";
import { Search, RefreshCw, Paperclip, Reply, Forward, Send, EyeOff, Eye, Pin, PinOff, Archive, ShieldAlert, Tag as TagIcon, SlidersHorizontal, Trash2, Copy } from "lucide-react";
import {
  ContextMenu,
  type ContextMenuState,
  type ContextMenuItem,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  Button,
  useConfirm,
  useToast,
} from "@rightplace/ui";
import { uiStore } from "../settings/desktopPreferences";
import { useEmailStore, type Message, type Thread, type Tag } from "./stores/emailStore";
import {
  selectedMailboxIdAtom,
  selectedAccountIdAtom,
  selectedMessageIdAtom,
  selectedMessageIdsAtom,
  selectedThreadIdAtom,
  searchQueryAtom,
  syncProgressAtom,
  emailListFilterAtom,
  projectEmailThreadsAtom,
} from "./stores/emailAtoms";
import {
  decodeMimeHeader,
  senderName,
} from "./lib/emailUtils";
import { useEmailShortcuts } from "./hooks/useEmailShortcuts";
import BulkActionBar from "./components/BulkActionBar";
import { useOpenCompose } from "./hooks/useOpenCompose";
import { contextAttr, copyContext, messageContext, threadContext, type ContextRequest } from "./lib/copyContext";

// ── Snippet Prefetch Queue (module-level) ─────────────────────────
//
// A thread row whose latest message has no body yet shows "…". When such a
// row scrolls into view, its thread is queued and the queue loads the preview
// (the latest message's readable body) one message at a time. Restores the
// list preview removed from Core on 2026-07-13 (8a4b469f6f), now through
// `fetchBody`, which downloads one text part instead of the whole message.

const SNIPPET_BATCH_SIZE = 10;
const snippetQueue = new Set<number>();
/** Threads already tried in this mailbox: a failed fetch is not retried on
 *  every scroll; opening the message still fetches it. */
const snippetTried = new Set<number>();
let snippetFlushTimer: ReturnType<typeof setTimeout> | null = null;
let snippetMailboxId: number | null = null;
let snippetRunning = false;

function enqueueSnippetPrefetch(threadId: number, mailboxId: number) {
  if (snippetMailboxId !== mailboxId) {
    clearSnippetQueue();
    snippetMailboxId = mailboxId;
  }
  if (snippetTried.has(threadId)) return;
  snippetQueue.add(threadId);
  if (snippetFlushTimer) clearTimeout(snippetFlushTimer);
  snippetFlushTimer = setTimeout(flushSnippetQueue, 500);
}

function flushSnippetQueue() {
  snippetFlushTimer = null;
  if (snippetRunning || snippetQueue.size === 0 || snippetMailboxId == null) return;
  const mailboxId = snippetMailboxId;
  const ids = Array.from(snippetQueue).slice(0, SNIPPET_BATCH_SIZE);
  for (const id of ids) {
    snippetQueue.delete(id);
    snippetTried.add(id);
  }
  snippetRunning = true;
  useEmailStore
    .getState()
    .prefetchSnippets(mailboxId, ids)
    .catch((e) => {
      console.warn("[email] prefetch snippets failed:", e);
    })
    .finally(() => {
      snippetRunning = false;
      // Rows that scrolled in meanwhile, or the rest of a long queue.
      if (snippetQueue.size > 0 && snippetMailboxId === mailboxId) {
        snippetFlushTimer = setTimeout(flushSnippetQueue, 500);
      }
    });
}

function clearSnippetQueue() {
  snippetQueue.clear();
  snippetTried.clear();
  if (snippetFlushTimer) {
    clearTimeout(snippetFlushTimer);
    snippetFlushTimer = null;
  }
  snippetMailboxId = null;
}

// ── Helpers ────────────────────────────────────────────────────────

/** Strip HTML tags, decode entities, remove invisible chars, and return first real text. */
// Zero-width & invisible Unicode characters to remove
const INVISIBLE_RE = /[\u200B-\u200F\u2028-\u202F\u2060-\u206F\uFEFF\u00AD\u034F\u061C\u180E\uFFFC]/g;
function stripHtml(text: string): string {
  return inertHtmlText(text)
    .replace(INVISIBLE_RE, "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "";
    const now = new Date();
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();

    if (isToday) {
      return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }

    const diffDays = Math.floor(
      (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffDays < 7 && diffDays >= 0) {
      return d.toLocaleDateString([], { weekday: "short" });
    }

    if (d.getFullYear() !== now.getFullYear()) {
      return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
    }

    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

// ── Advanced Search ────────────────────────────────────────────────

interface SearchFilter {
  accountId: number;
  mailboxId?: number;
  textQuery?: string;
  from?: string;
  to?: string;
  subject?: string;
  before?: string;
  after?: string;
  hasAttachment?: boolean;
  isUnread?: boolean;
  isStarred?: boolean;
  limit?: number;
}

const ADVANCED_SEARCH_RE =
  /\b(from|to|subject|before|after):|has:attachment|is:(unread|starred)/;

function parseSearchQuery(
  input: string,
  accountId: number,
  mailboxId?: number
): SearchFilter {
  const filter: SearchFilter = { accountId, mailboxId };
  const remaining: string[] = [];

  for (const token of input.split(/\s+/)) {
    if (!token) continue;
    if (token.startsWith("from:")) filter.from = token.slice(5);
    else if (token.startsWith("to:")) filter.to = token.slice(3);
    else if (token.startsWith("subject:")) filter.subject = token.slice(8);
    else if (token.startsWith("before:")) filter.before = token.slice(7);
    else if (token.startsWith("after:")) filter.after = token.slice(6);
    else if (token === "has:attachment") filter.hasAttachment = true;
    else if (token === "is:unread") filter.isUnread = true;
    else if (token === "is:starred") filter.isStarred = true;
    else remaining.push(token);
  }

  if (remaining.length > 0) filter.textQuery = remaining.join(" ");
  return filter;
}

// ── Component ──────────────────────────────────────────────────────

const PAGE_SIZE = 50;
const LOCAL_SEARCH_DEBOUNCE_MS = 200;
const MIN_LOCAL_SEARCH_CHARS = 2;

export default function EmailMessageList({ overrideThreads }: { overrideThreads?: Thread[] } = {}) {
  const openCompose = useOpenCompose();
  const selectedMailboxId = useAtomValue(selectedMailboxIdAtom);
  const selectedAccountId = useAtomValue(selectedAccountIdAtom);
  const [selectedMessageId, setSelectedMessageId] = useAtom(selectedMessageIdAtom);
  const [searchQuery, setSearchQuery] = useAtom(searchQueryAtom);
  const [selectedIds, setSelectedIds] = useAtom(selectedMessageIdsAtom);
  const setSelectedThreadId = useSetAtom(selectedThreadIdAtom);
  const selectedThreadId = useAtomValue(selectedThreadIdAtom);
  const syncProgress = useAtomValue(syncProgressAtom);
  const [listFilter, setListFilter] = useAtom(emailListFilterAtom);
  const setProjectEmailThreads = useSetAtom(projectEmailThreadsAtom);
  const threads = useEmailStore((s) => s.threads);
  const loadThreads = useEmailStore((s) => s.loadThreads);
  const loadMoreThreads = useEmailStore((s) => s.loadMoreThreads);
  const threadError = useEmailStore((s) => selectedMailboxId ? s.threadErrors[selectedMailboxId] : undefined);
  const threadLoading = useEmailStore((s) => selectedMailboxId ? s.loading[`threads_${selectedMailboxId}`] === true : false);
  const categoryFilter = useEmailStore((s) => s.categoryFilter);
  const setCategoryFilter = useEmailStore((s) => s.setCategoryFilter);
  const searchMessages = useEmailStore((s) => s.searchMessages);
  const setFlags = useEmailStore((s) => s.setFlags);
  const moveMessages = useEmailStore((s) => s.moveMessages);
  const archiveMessages = useEmailStore((s) => s.archiveMessages);
  const deleteMessages = useEmailStore((s) => s.deleteMessages);
  const confirm = useConfirm();
  const showToast = useToast();

  // Optimistic removal: on archive/delete a row slides out immediately and is
  // dropped from the list, assuming the op succeeds. If it fails, the row is
  // restored and an error toast is shown.
  const [removingIds, setRemovingIds] = useState<Set<number>>(new Set());
  const [hiddenIds, setHiddenIds] = useState<Set<number>>(new Set());
  const removeThreadOptimistically = useCallback(
    (threadId: number, op: () => Promise<void>, label: string) => {
      setRemovingIds((prev) => new Set(prev).add(threadId));
      let cancelled = false;
      const hideTimer = window.setTimeout(() => {
        if (!cancelled) setHiddenIds((prev) => new Set(prev).add(threadId));
      }, 240);
      op().catch((err) => {
        // Bring the row back and report the failure.
        cancelled = true;
        window.clearTimeout(hideTimer);
        setRemovingIds((prev) => {
          const next = new Set(prev);
          next.delete(threadId);
          return next;
        });
        setHiddenIds((prev) => {
          const next = new Set(prev);
          next.delete(threadId);
          return next;
        });
        showToast({ title: `Couldn't ${label} email`, message: String(err) });
      });
    },
    [showToast],
  );
  const mailboxes = useEmailStore((s) => s.mailboxes);
  const loadTags = useEmailStore((s) => s.loadTags);
  const tagMessages = useEmailStore((s) => s.tagMessages);
  const untagMessages = useEmailStore((s) => s.untagMessages);
  const tagsForMessages = useEmailStore((s) => s.tagsForMessages);
  const [accountTags, setAccountTags] = useState<Tag[]>([]);
  const [searchResults, setSearchResults] = useState<Message[]>([]);
  const [searching, setSearching] = useState(false);
  const [serverSearching, setServerSearching] = useState(false);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const serverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchGenerationRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  // State-backed scroll element so the virtualizer re-reads the container rect
  // once layout settles. On a cold app start the flex height-chain can still be
  // 0 at the mount layout-effect; the virtualizer would cache that 0-height rect
  // and render no rows until a remount (the "empty until I switch tabs and come
  // back" bug). Tracking the element in state makes getScrollElement return a
  // changed value (null → el) after mount, which forces the virtualizer to
  // re-observe the (now sized) container.
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const setScrollRef = useCallback((el: HTMLDivElement | null) => {
    scrollRef.current = el;
    setScrollEl(el);
  }, []);
  const loadingMoreRef = useRef(false);
  const restoredRef = useRef(false);
  const isRestoringRef = useRef(true);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);

  // Clear selection when mailbox changes (skip during initial restore).
  useEffect(() => {
    if (isRestoringRef.current) {
      isRestoringRef.current = false;
      return;
    }
    setSelectedIds(new Set());
    setSelectedThreadId(null);
    setSelectedMessageId(null);
    clearSnippetQueue();
    unreadSnapshotRef.current = new Set();
    setRemovingIds(new Set());
    setHiddenIds(new Set());
  }, [selectedMailboxId]);

  // Load threads when mailbox OR the smart-category filter changes.
  // (setCategoryFilter clears the thread cache, so this reload repopulates it.)
  useEffect(() => {
    if (!selectedMailboxId) return;
    loadThreads(selectedMailboxId, PAGE_SIZE).catch(() => {});
  }, [selectedMailboxId, categoryFilter]);

  // Keep the account's tag list ready for the right-click "Tag" submenu.
  useEffect(() => {
    if (!selectedAccountId) {
      setAccountTags([]);
      return;
    }
    loadTags(selectedAccountId)
      .then(setAccountTags)
      .catch(() => setAccountTags([]));
  }, [selectedAccountId, loadTags]);

  // Server-side search (IMAP): fetches + persists matches, then merges them
  // into the local results. Best-effort — failures keep the local results.
  const runServerSearch = useCallback(
    async (query: string, accountId: number, mailboxId: number, generation: number) => {
      setServerSearching(true);
      try {
        const serverResults = await callEmail<Message[]>("searchServer", {
          accountId,
          mailboxId,
          query,
          limit: 50,
        });
        if (searchGenerationRef.current !== generation) return; // stale
        setSearchResults((prev) => {
          const byId = new Map<number, Message>();
          for (const m of prev) byId.set(m.id, m);
          for (const m of serverResults) byId.set(m.id, m);
          return Array.from(byId.values()).sort((a, b) =>
            String(b.date ?? "").localeCompare(String(a.date ?? ""))
          );
        });
      } catch {
        // best-effort: keep local results
      } finally {
        if (searchGenerationRef.current === generation) setServerSearching(false);
      }
    },
    []
  );

  // Keep typing responsive: query state updates immediately, but local FTS is
  // deferred and guarded by a monotonic generation so slow responses can never
  // overwrite a newer query or mailbox selection.
  useEffect(() => {
    const generation = ++searchGenerationRef.current;
    const query = searchQuery.trim();
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (serverTimerRef.current) clearTimeout(serverTimerRef.current);

    if (query.length < MIN_LOCAL_SEARCH_CHARS || !selectedAccountId) {
      setSearchResults([]);
      setSearching(false);
      setServerSearching(false);
      return;
    }

    setSearching(true);
    searchTimerRef.current = setTimeout(() => {
      void (async () => {
        try {
          const hasAdvanced = ADVANCED_SEARCH_RE.test(query);
          const results = hasAdvanced
            ? await invoke<Message[]>("email_search_advanced", {
                filter: parseSearchQuery(query, selectedAccountId, selectedMailboxId ?? undefined),
              })
            : await searchMessages(selectedAccountId, query, selectedMailboxId ?? undefined);
          if (searchGenerationRef.current === generation) setSearchResults(results);
        } catch {
          if (searchGenerationRef.current === generation) setSearchResults([]);
        } finally {
          if (searchGenerationRef.current === generation) setSearching(false);
        }

        if (selectedMailboxId != null && searchGenerationRef.current === generation) {
          serverTimerRef.current = setTimeout(() => {
            void runServerSearch(query, selectedAccountId, selectedMailboxId, generation);
          }, 400);
        }
      })();
    }, LOCAL_SEARCH_DEBOUNCE_MS);

    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      if (serverTimerRef.current) clearTimeout(serverTimerRef.current);
    };
  }, [searchQuery, selectedAccountId, selectedMailboxId, runServerSearch, searchMessages]);

  const handleSearch = useCallback((query: string) => {
    setSearchQuery(query);
  }, [setSearchQuery]);

  const searchActive = searchQuery.trim().length >= MIN_LOCAL_SEARCH_CHARS;

  // When a search result message is selected, the viewer auto-marks it as read.
  // Update the local searchResults copy so the unread dot disappears.
  useEffect(() => {
    if (!searchActive || selectedMessageId == null) return;
    setSearchResults((prev) => {
      const idx = prev.findIndex((m) => m.id === selectedMessageId);
      if (idx < 0 || prev[idx].isSeen) return prev;
      const updated = [...prev];
      updated[idx] = { ...updated[idx], isSeen: true };
      return updated;
    });
  }, [selectedMessageId, searchActive]);

  const allThreads = overrideThreads ?? (selectedMailboxId ? threads[selectedMailboxId] || [] : []);

  // In unread mode, threads stay in the list after being read — just the dot disappears.
  // Snapshot is updated synchronously during render so displayThreads is always stable.
  const unreadSnapshotRef = useRef<Set<number>>(new Set());
  if (listFilter === "unread") {
    for (const t of allThreads) {
      if (t.hasUnread) unreadSnapshotRef.current.add(t.id);
    }
  } else if (unreadSnapshotRef.current.size > 0) {
    unreadSnapshotRef.current = new Set();
  }

  const visibleThreads = hiddenIds.size > 0 ? allThreads.filter((t) => !hiddenIds.has(t.id)) : allThreads;
  const displayThreads = listFilter === "unread"
    ? visibleThreads.filter((t) => unreadSnapshotRef.current.has(t.id))
    : visibleThreads;

  const virtualizer = useVirtualizer({
    count: displayThreads.length,
    getScrollElement: () => scrollEl,
    estimateSize: () => 72,
    overscan: 10,
  });
  const searchVirtualizer = useVirtualizer({
    count: searchResults.length,
    getScrollElement: () => scrollEl,
    estimateSize: () => 72,
    overscan: 10,
  });

  // Scroll to persisted thread on initial restore
  const threadCount = allThreads.length;
  useEffect(() => {
    if (restoredRef.current || !selectedThreadId || !selectedMailboxId) return;
    if (allThreads.length === 0) return;
    const idx = allThreads.findIndex((t) => t.id === selectedThreadId);
    if (idx >= 0) {
      restoredRef.current = true;
      requestAnimationFrame(() => {
        virtualizer.scrollToIndex(idx, { align: "center" });
      });
    }
  }, [selectedMailboxId, selectedThreadId, threadCount]);

  const isLoading = searching;

  // ── Thread click ────────────────────────────────────────────────
  const handleThreadClick = useCallback(
    (thread: Thread) => {
      restoredRef.current = true; // prevent restore-scroll on user click
      setSelectedThreadId(thread.id);
      setSelectedMessageId(null);
    },
    [setSelectedThreadId, setSelectedMessageId]
  );

  // ── Keyboard shortcuts ────────────────────────────────────────────
  const listHandlers = {
    nextMessage: () => {
      const idx = displayThreads.findIndex((t) => t.id === selectedThreadId);
      if (idx < displayThreads.length - 1) {
        handleThreadClick(displayThreads[idx + 1]);
      }
    },
    prevMessage: () => {
      const idx = displayThreads.findIndex((t) => t.id === selectedThreadId);
      if (idx > 0) {
        handleThreadClick(displayThreads[idx - 1]);
      }
    },
    openMessage: () => {
      // Thread viewer already shows when a thread is selected; no-op
    },
  };
  useEmailShortcuts("list", listHandlers);

  // ── Context menu helpers ──────────────────────────────────────────

  /** Optimistically update thread flags in both zustand store and project email atom. */
  const updateThreadFlags = useCallback(
    (threadId: number, patch: Partial<Thread>, mailboxId?: number | null) => {
      const mbId = mailboxId ?? selectedMailboxId;
      if (mbId) {
        useEmailStore.setState((s) => {
          const list = s.threads[mbId];
          if (!list) return s;
          return { threads: { ...s.threads, [mbId]: list.map((t) => t.id === threadId ? { ...t, ...patch } : t) } };
        });
      }
      setProjectEmailThreads((prev) =>
        prev.map((t) => t.id === threadId ? { ...t, ...patch } : t)
      );
    },
    [selectedMailboxId, setProjectEmailThreads],
  );

  const buildContextMenuItems = useCallback(
    (
      mailboxId: number | null,
      accountId: number | null,
      msgId: number,
      isUnread: boolean,
      msgIds?: number[],
      isFlagged?: boolean,
      threadId?: number,
      currentCategory?: string | null,
      assignedTagIds?: Set<number>,
      contextRequest?: ContextRequest,
    ): ContextMenuItem[] => {
      const ids = msgIds ?? [msgId];
      // Mailbox list for the thread's account (project views have no global
      // selection, so resolve from the passed account).
      const acctMailboxes = accountId ? mailboxes[accountId] || [] : [];
      // Archive target: a real Archive folder, else Gmail's All Mail (the
      // backend removes the \Inbox label for Gmail-style archive).
      const archiveTarget =
        acctMailboxes.find((mb) => mb.role === "archive") ??
        acctMailboxes.find((mb) => mb.role === "all");
      const spamMailbox = acctMailboxes.find((mb) => mb.role === "spam");

      // Smart-category override (sticky). Refresh the list after so a
      // category-filtered view picks up the move.
      const categoryChildren: ContextMenuItem[] = (
        [
          ["person", "People"],
          ["notification", "Notifications"],
          ["newsletter", "Newsletters"],
        ] as const
      ).map(([value, label]) => ({
        label,
        checked: currentCategory === value,
        onAction: () => {
          callEmail("setCategory", { input: { messageIds: ids, category: value } })
            .then(() => {
              if (mailboxId) {
                loadThreads(mailboxId, PAGE_SIZE).catch(() => {});
              }
            })
            .catch(() => {});
        },
      }));

      // Toggle existing account tags on the selected message(s).
      const tagChildren: ContextMenuItem[] =
        accountTags.length === 0
          ? [{ label: "No tags yet", disabled: true, onAction: () => {} }]
          : accountTags.map((t) => {
              const isAssigned = assignedTagIds?.has(t.id) ?? false;
              return {
                label: t.name,
                color: t.color ?? undefined,
                checked: isAssigned,
                onAction: () => {
                  const op = isAssigned
                    ? untagMessages(ids, t.id)
                    : tagMessages(ids, t.id);
                  op.catch(() => {});
                },
              };
            });

      return [
        {
          label: "Reply",
          icon: Reply,
          shortcut: "R",
          onAction: () => {
            openCompose({
              accountId,
              mode: "reply",
              replyToId: msgId,
            }).catch(() => {});
          },
        },
        {
          label: "Forward",
          icon: Forward,
          shortcut: "F",
          onAction: () => {
            openCompose({
              accountId,
              mode: "forward",
              replyToId: msgId,
            }).catch(() => {});
          },
        },
        { label: "", separator: true, onAction: () => {} },
        {
          label: "Send Again",
          icon: Send,
          onAction: () => {
            openCompose({
              accountId,
              mode: "forward",
              replyToId: msgId,
            }).catch(() => {});
          },
        },
        {
          label: isUnread ? "Mark as Read" : "Mark as Unread",
          icon: isUnread ? Eye : EyeOff,
          onAction: () => {
            if (!mailboxId) return;
            setFlags(ids, mailboxId, { isSeen: isUnread }).catch(() => {});
            if (threadId != null) {
              updateThreadFlags(threadId, { hasUnread: !isUnread }, mailboxId);
            }
          },
        },
        {
          label: isFlagged ? "Unpin" : "Pin",
          icon: isFlagged ? PinOff : Pin,
          onAction: () => {
            if (!mailboxId) return;
            setFlags(ids, mailboxId, { isFlagged: !isFlagged }).catch(() => {});
            if (threadId != null) {
              updateThreadFlags(threadId, { isFlagged: !isFlagged }, mailboxId);
            }
          },
        },
        { label: "", separator: true, onAction: () => {} },
        {
          label: "Mark as Spam",
          icon: ShieldAlert,
          disabled: !spamMailbox || spamMailbox.id === mailboxId,
          onAction: () => {
            if (!mailboxId || !spamMailbox) return;
            moveMessages(ids, mailboxId, spamMailbox.id).catch(() => {});
          },
        },
        {
          label: "Archive",
          icon: Archive,
          shortcut: "E",
          disabled: !archiveTarget || archiveTarget.id === mailboxId,
          onAction: () => {
            if (!mailboxId || !archiveTarget) return;
            const mbId = mailboxId;
            if (threadId != null) {
              removeThreadOptimistically(threadId, () => archiveMessages(ids, mbId), "archive");
            } else {
              archiveMessages(ids, mbId).catch(() => {});
            }
          },
        },
        { label: "", separator: true, onAction: () => {} },
        {
          label: "Category",
          icon: SlidersHorizontal,
          onAction: () => {},
          children: categoryChildren,
        },
        {
          label: "Tag",
          icon: TagIcon,
          onAction: () => {},
          children: tagChildren,
        },
        ...(contextRequest
          ? ([
              { label: "", separator: true, onAction: () => {} },
              {
                // An rpid for this email, for handing it to the user's agent.
                label: "Copy context",
                icon: Copy,
                onAction: () => {
                  copyContext(contextRequest)
                    .then((rpid) => showToast({ title: rpid ? `Copied ${rpid}` : "Copied context", severity: "success" }))
                    .catch(() => showToast({ title: "Could not copy context", severity: "error" }));
                },
              },
            ] as ContextMenuItem[])
          : []),
        // Delete — opt-in via Settings → Messages → Deleting → "Enable Delete".
        // Read live so toggling the setting takes effect on the next right-click.
        ...(uiStore.get("app_prefs", "rp:emailEnableDelete") === "1"
          ? ([
              { label: "", separator: true, onAction: () => {} },
              {
                label: "Delete",
                icon: Trash2,
                danger: true,
                onAction: () => {
                  if (!mailboxId) return;
                  const mbId = mailboxId;
                  confirm({
                    title: "Delete email?",
                    description: `Permanently delete ${ids.length > 1 ? `${ids.length} messages` : "this message"}? This cannot be undone.`,
                    confirmLabel: "Delete",
                    variant: "danger",
                  }).then((ok) => {
                    if (!ok) return;
                    if (threadId != null) {
                      removeThreadOptimistically(threadId, () => deleteMessages(ids, mbId), "delete");
                    } else {
                      deleteMessages(ids, mbId).catch(() => {});
                    }
                  });
                },
              },
            ] as ContextMenuItem[])
          : []),
      ];
    },
    [mailboxes, accountTags, setFlags, moveMessages, archiveMessages, tagMessages, untagMessages, loadThreads, updateThreadFlags, confirm, deleteMessages, removeThreadOptimistically, showToast],
  );

  // ── Context menu (MessageRow — search results) ──────────────────
  const handleContextMenu = useCallback(
    (msg: Message, e: React.MouseEvent) => {
      e.preventDefault();
      const posX = e.clientX;
      const posY = e.clientY;
      const cat = (msg as { category?: string | null }).category ?? null;
      tagsForMessages([msg.id])
        .then((map) => {
          const assigned = new Set((map[msg.id] ?? []).map((t) => t.id));
          setCtxMenu({
            x: posX,
            y: posY,
            items: buildContextMenuItems(selectedMailboxId, selectedAccountId, msg.id, !msg.isSeen, undefined, undefined, undefined, cat, assigned, messageContext(msg, decodeMimeHeader(msg.subject))),
          });
        })
        .catch(() => {
          setCtxMenu({
            x: posX,
            y: posY,
            items: buildContextMenuItems(selectedMailboxId, selectedAccountId, msg.id, !msg.isSeen, undefined, undefined, undefined, cat, new Set(), messageContext(msg, decodeMimeHeader(msg.subject))),
          });
        });
    },
    [buildContextMenuItems, tagsForMessages, selectedMailboxId, selectedAccountId],
  );

  // ── Context menu (ThreadRow — main list) ────────────────────────
  const handleThreadContextMenu = useCallback(
    (thread: Thread, e: React.MouseEvent) => {
      e.preventDefault();
      // Project-email views have no global mailbox; fall back to the thread's own.
      const mbId = selectedMailboxId ?? thread.mailboxId;
      if (!mbId) return;
      const posX = e.clientX;
      const posY = e.clientY;

      // Fetch all messages in thread for reply/forward and bulk actions
      callEmail<Message[]>("listMessages", {
        mailboxId: mbId,
        threadId: thread.id,
        limit: 200,
      })
        .then(async (messages) => {
          if (messages.length === 0) return;
          const latest = messages[messages.length - 1];
          const allIds = messages.map((m) => m.id);
          const cat = (latest as { category?: string | null }).category ?? null;
          // Union of tags across the thread's messages → checkmark state.
          const assigned = new Set<number>();
          try {
            const map = await tagsForMessages(allIds);
            for (const tags of Object.values(map)) {
              for (const t of tags) assigned.add(t.id);
            }
          } catch {
            // best-effort: show the menu with no tag checkmarks
          }
          setCtxMenu({
            x: posX,
            y: posY,
            items: buildContextMenuItems(mbId, latest.accountId, latest.id, thread.hasUnread, allIds, thread.isFlagged, thread.id, cat, assigned, threadContext(thread, thread.subject || "(no subject)")),
          });
        })
        .catch(() => {});
    },
    [selectedMailboxId, buildContextMenuItems, tagsForMessages],
  );

  // Infinite scroll — load more threads when near bottom
  const tryLoadMore = useCallback(() => {
    if (!selectedMailboxId || searchActive || loadingMoreRef.current) return;
    const cursor = useEmailStore.getState().threadNextCursor[selectedMailboxId];
    if (!cursor) return;
    loadingMoreRef.current = true;
    loadMoreThreads(selectedMailboxId, PAGE_SIZE)
      .catch(() => {})
      .finally(() => { loadingMoreRef.current = false; });
  }, [loadMoreThreads, selectedMailboxId, searchActive]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 300) {
      tryLoadMore();
    }
  }, [tryLoadMore]);

  // When filtered list is too short to scroll, auto-load more
  useEffect(() => {
    if (listFilter !== "unread" || searchActive || !selectedMailboxId) return;
    const el = scrollRef.current;
    if (!el) return;
    // Check after a frame so the virtualizer has rendered
    const timer = setTimeout(() => {
      if (el.scrollHeight <= el.clientHeight && displayThreads.length > 0) {
        tryLoadMore();
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [displayThreads.length, listFilter, searchActive, selectedMailboxId, tryLoadMore]);

  if (!selectedMailboxId && !overrideThreads) {
    return (
      <div className="comp-email-message-list flex flex-col h-full">
        <div className="flex-1 flex items-center justify-center">
          <p className="opacity-70">Select a mailbox</p>
        </div>
      </div>
    );
  }

  return (
    <div className="comp-email-message-list flex flex-col h-full">
      {/* Search bar — matches viewer action bar h-10 */}
      <div className="comp-email-message-list__search shrink-0 flex items-center gap-2 px-2.5 h-8 border-b-[0.5px] border-border">
        <div className="comp-email-message-list__search-box flex items-center gap-2 flex-1">
          <Search size={13} className="shrink-0 opacity-40" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Search messages..."
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            className="comp-email-message-list__search-input flex-1 bg-transparent outline-none placeholder:opacity-40"
          />
        </div>
        {serverSearching && (
          <span className="comp-email-message-list__search-status shrink-0 opacity-70">
            Searching server…
          </span>
        )}
      </div>

      {/* Filter bar: smart-category dropdown (Spark-style) + unread toggle */}
      <div
        className="comp-email-message-list__filter-tabs shrink-0 flex items-center gap-2 px-2.5 border-b-[0.5px] border-border"
        style={{ height: "var(--toolbar-height)" }}
      >
        <Select
          value={categoryFilter}
          onValueChange={(v) =>
            setCategoryFilter(v as "all" | "person" | "notification" | "newsletter").catch(() => {})
          }
        >
          <SelectTrigger
            size="sm"
            className="comp-email-message-list__category-select w-[150px]"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            <SelectItem value="person">People</SelectItem>
            <SelectItem value="notification">Notifications</SelectItem>
            <SelectItem value="newsletter">Newsletters</SelectItem>
          </SelectContent>
        </Select>
        <div className="grow" />
        <button
          className={`comp-email-message-list__filter-tab px-2 py-0.5 rounded font-medium ${
            listFilter === "unread"
              ? "bg-foreground/10 text-foreground"
              : "text-foreground/70 hover:text-foreground"
          }`}
          onClick={() => setListFilter(listFilter === "unread" ? "all" : "unread")}
        >
          Unread
        </button>
      </div>

      {/* Bulk action bar */}
      <BulkActionBar />

      {/* Message / Thread list */}
      <div
        ref={setScrollRef}
        onScroll={handleScroll}
        className="comp-email-message-list__items flex-1 overflow-y-auto min-h-0"
      >
        {searchActive ? (
          // ── Search results (flat messages) ─────────────────────
          isLoading && searchResults.length === 0 ? (
            <div className="flex items-center justify-center py-12">
              <RefreshCw size={14} className="animate-spin opacity-30" />
            </div>
          ) : searchResults.length === 0 ? (
            <div className="flex items-center justify-center py-12">
              <p className="opacity-40">No results</p>
            </div>
          ) : (
            <div style={{ height: searchVirtualizer.getTotalSize(), position: "relative" }}>
              {searchVirtualizer.getVirtualItems().map((vItem) => {
                const msg = searchResults[vItem.index];
                return (
                  <div
                    key={msg.id}
                    ref={searchVirtualizer.measureElement}
                    data-index={vItem.index}
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${vItem.start}px)` }}
                  >
                    <MessageRow
                      msg={msg}
                      mailboxId={selectedMailboxId}
                      isActive={selectedMessageId === msg.id}
                      isChecked={selectedIds.has(msg.id)}
                      onClick={() => { setSelectedIds(new Set()); setSelectedMessageId(msg.id); }}
                      onContextMenu={(e) => handleContextMenu(msg, e)}
                    />
                  </div>
                );
              })}
            </div>
          )
        ) : (
          // ── Thread list ────────────────────────────────────────
          displayThreads.length === 0 ? (
            <div className="flex items-center justify-center py-12">
              {threadError ? (
                <div role="alert" className="comp-email-message-list__load-error flex flex-col items-center gap-2 text-center">
                  <ShieldAlert size={16} />
                  <p>{threadError}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="comp-email-message-list__retry-button"
                    onClick={() => {
                      if (!selectedMailboxId) return;
                      loadThreads(selectedMailboxId, PAGE_SIZE, undefined, { force: true }).catch(() => {});
                    }}
                  >
                    Retry
                  </Button>
                </div>
              ) : threadLoading || (selectedAccountId && Object.values(syncProgress).some(
                (p) => p.accountId === selectedAccountId && p.percent < 100
              )) ? (
                <div className="flex flex-col items-center gap-2 opacity-60">
                  <RefreshCw className="h-5 w-5 animate-spin" />
                  <p className="text-sm">Syncing messages…</p>
                </div>
              ) : (
                <p className="opacity-40">No conversations</p>
              )}
            </div>
          ) : (
            <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
              {virtualizer.getVirtualItems().map((vItem) => {
                const thread = displayThreads[vItem.index];
                return (
                  <div
                    key={thread.id}
                    ref={virtualizer.measureElement}
                    data-index={vItem.index}
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${vItem.start}px)` }}
                  >
                    <ThreadRow
                      thread={thread}
                      isActive={selectedThreadId === thread.id}
                      removing={removingIds.has(thread.id)}
                      onClick={() => handleThreadClick(thread)}
                      onContextMenu={(e) => handleThreadContextMenu(thread, e)}
                    />
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>

      <ContextMenu state={ctxMenu} onClose={() => setCtxMenu(null)} />
    </div>
  );
}

// ── Thread Row ────────────────────────────────────────────────────

function ThreadRow({
  thread,
  isActive,
  removing,
  onClick,
  onContextMenu,
}: {
  thread: Thread;
  isActive: boolean;
  removing?: boolean;
  onClick: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
}) {
  const rowRef = useRef<HTMLButtonElement>(null);
  const fromDisplay = senderName(thread.fromName, thread.fromAddress);
  const subject = thread.subject || "(no subject)";

  // Observe visibility — when a stale-snippet thread scrolls into view, enqueue prefetch
  useEffect(() => {
    if (!thread.snippetStale) return;
    const el = rowRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          enqueueSnippetPrefetch(thread.id, thread.mailboxId);
          observer.disconnect();
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [thread.id, thread.snippetStale, thread.mailboxId]);

  return (
    <button
      ref={rowRef}
      {...ctxAttrs({ type: "email.thread", id: String(thread.id), label: subject, source: thread.mailboxId != null ? String(thread.mailboxId) : undefined })}
      {...contextAttr(threadContext(thread, thread.subject || "(no subject)"))}
      className={`comp-email-message-list__thread-row w-full text-left px-3 py-2.5 border-b-[0.5px] border-border/40 select-none ${
        isActive ? "bg-primary/[0.08]" : "hover:bg-foreground/[0.03]"
      }`}
      style={{
        transition: "transform 200ms ease-out, opacity 200ms ease-out",
        transform: removing ? "translateX(100%)" : "translateX(0)",
        opacity: removing ? 0 : 1,
        pointerEvents: removing ? "none" : undefined,
      }}
      onClick={onClick}
      onContextMenu={onContextMenu}
    >
      {/* Row 1: pin + unread dot + sender + count + date */}
      <div className="comp-email-message-list__thread-sender-row flex items-center gap-2 leading-[1.35]">
        {thread.isFlagged && (
          <Pin size={12} className="comp-email-message-list__thread-pin shrink-0 text-amber-500 fill-amber-500 rotate-45" />
        )}
        {thread.hasUnread && (
          <div className="comp-email-message-list__unread-dot shrink-0 w-1.5 h-1.5 rounded-full bg-primary" />
        )}
        <span
          className={`comp-email-message-list__thread-sender truncate flex-1 ${
            thread.hasUnread ? "font-semibold text-foreground" : "font-medium text-foreground/80"
          }`}
        >
          {fromDisplay}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {thread.msgCount > 1 && (
            <span className="comp-email-message-list__thread-count bg-muted text-muted-foreground text-[10px] px-1.5 py-0 rounded-full min-w-[18px] text-center leading-[18px]">
              {thread.msgCount}
            </span>
          )}
          <span
            className={`comp-email-message-list__thread-date tabular-nums ${
              thread.hasUnread ? "text-foreground/70 font-medium" : "text-foreground/50"
            }`}
          >
            {formatDate(thread.latestDate)}
          </span>
        </div>
      </div>

      {/* Row 2: subject */}
      <div className="comp-email-message-list__thread-subject-row flex items-center gap-1 min-w-0 leading-[1.35]">
        <span
          className={`comp-email-message-list__thread-subject truncate flex-1 min-w-0 ${
            thread.hasUnread ? "font-medium text-foreground" : "text-foreground/70"
          }`}
        >
          {subject}
        </span>
        {thread.hasAttachments && (
          <Paperclip size={11} className="comp-email-message-list__thread-attachment-icon shrink-0 text-foreground/40" />
        )}
      </div>

      {/* Row 3: snippet — show body excerpt when available, "…" when not yet loaded or same as subject */}
      <p className="comp-email-message-list__thread-snippet truncate min-w-0 text-foreground/40 leading-[1.35]">
        {thread.snippet && thread.snippet !== thread.subject ? stripHtml(thread.snippet) : "\u2026"}
      </p>
    </button>
  );
}

// ── Message Row ───────────────────────────────────────────────────

function MessageRow({
  msg,
  mailboxId,
  isActive,
  isChecked,
  onClick,
  onContextMenu,
}: {
  msg: Message;
  mailboxId: number | null;
  isActive: boolean;
  isChecked: boolean;
  onClick: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
}) {
  const isUnread = !msg.isSeen;
  const name = senderName(msg.fromName, msg.fromAddress);
  const subject = decodeMimeHeader(msg.subject);
  const hasExcerpt = msg.bodyFetched && msg.snippet && msg.snippet !== msg.subject;
  const excerpt = hasExcerpt ? stripHtml(msg.snippet!) : null;

  return (
    <button
      {...ctxAttrs({ type: "email.message", id: String(msg.id), label: subject, source: mailboxId != null ? String(mailboxId) : undefined })}
      {...contextAttr(messageContext(msg, subject))}
      onClick={onClick}
      onContextMenu={onContextMenu}
      className={`comp-email-message-list__row group w-full text-left flex items-start gap-2 pl-3 pr-3 py-2 border-b-[0.5px] border-border/40 transition-colors ${
        isActive
          ? "bg-primary/[0.08]"
          : isChecked
            ? "bg-primary/[0.05]"
            : "hover:bg-foreground/[0.03]"
      }`}
    >
      {/* Unread dot — fixed-width column so layout doesn't shift */}
      <div className="comp-email-message-list__dot-col shrink-0 w-2 flex items-center justify-center mt-1.5">
        {isUnread && (
          <div className="comp-email-message-list__unread-dot w-2 h-2 rounded-full bg-primary" />
        )}
      </div>

      {/* Content */}
      <div className="comp-email-message-list__content flex-1 min-w-0 leading-[1.35]">
        {/* Row 1: sender + date */}
        <div className="comp-email-message-list__sender-row flex items-center gap-2">
          <span
            className={`comp-email-message-list__sender truncate flex-1 ${
              isUnread ? "font-bold text-foreground" : "font-semibold text-foreground/80"
            }`}
          >
            {name}
          </span>
          <span
            className={`comp-email-message-list__date shrink-0 tabular-nums ${
              isUnread ? "text-foreground/70 font-medium" : "text-foreground/50"
            }`}
          >
            {formatDate(msg.date)}
          </span>
        </div>

        {/* Row 2: subject + attachment */}
        <div className="comp-email-message-list__subject-row flex items-center gap-1">
          <span
            className={`comp-email-message-list__subject truncate flex-1 ${
              isUnread ? "font-medium text-foreground" : "text-foreground/70"
            }`}
          >
            {subject || "(no subject)"}
          </span>
          {msg.hasAttachments && (
            <Paperclip size={10} className="comp-email-message-list__attachment-icon shrink-0 opacity-40" />
          )}
        </div>

        {/* Row 3: body excerpt — always present, "..." until loaded */}
        <p
          className={`comp-email-message-list__snippet truncate ${
            excerpt
              ? isUnread ? "text-foreground/50" : "text-foreground/40"
              : "text-foreground/20"
          }`}
        >
          {excerpt || "\u2026"}
        </p>
      </div>
    </button>
  );
}
