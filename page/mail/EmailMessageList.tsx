import { useEffect, useRef, useCallback, useState } from "react";
import { useVirtualList as useVirtualizer } from "./hooks/useVirtualList";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { invoke } from "./lib/host";
import { callEmail } from "./lib/emailMethods";
import { ctxAttrs } from "./lib/contextAnchor";
import { Search, RefreshCw, Paperclip, Pin, ShieldAlert } from "lucide-react";
import {
  ContextMenu,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  Button,
} from "@rightplace/ui";
import { useEmailStore, type Message, type Thread } from "./stores/emailStore";
import {
  selectedMailboxIdAtom,
  selectedAccountIdAtom,
  selectedMessageIdAtom,
  selectedMessageIdsAtom,
  selectedThreadIdAtom,
  searchQueryAtom,
  syncProgressAtom,
  emailListFilterAtom,
} from "./stores/emailAtoms";
import {
  decodeMimeHeader,
  senderName,
} from "./lib/emailUtils";
import { useEmailShortcuts } from "./hooks/useEmailShortcuts";
import BulkActionBar from "./components/BulkActionBar";
import EmailLayoutToggle from "./components/EmailLayoutToggle";
import { useEmailRowMenu } from "./hooks/useEmailRowMenu";
import { clearSnippetQueue, enqueueSnippetPrefetch } from "./lib/snippetQueue";
import { formatDate, stripHtml } from "./lib/rowText";
import { contextAttr, messageContext, threadContext } from "./lib/copyContext";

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
  const selectedMailboxId = useAtomValue(selectedMailboxIdAtom);
  const selectedAccountId = useAtomValue(selectedAccountIdAtom);
  const [selectedMessageId, setSelectedMessageId] = useAtom(selectedMessageIdAtom);
  const [searchQuery, setSearchQuery] = useAtom(searchQueryAtom);
  const [selectedIds, setSelectedIds] = useAtom(selectedMessageIdsAtom);
  const setSelectedThreadId = useSetAtom(selectedThreadIdAtom);
  const selectedThreadId = useAtomValue(selectedThreadIdAtom);
  const syncProgress = useAtomValue(syncProgressAtom);
  const [listFilter, setListFilter] = useAtom(emailListFilterAtom);
  const threads = useEmailStore((s) => s.threads);
  const loadThreads = useEmailStore((s) => s.loadThreads);
  const loadMoreThreads = useEmailStore((s) => s.loadMoreThreads);
  const threadError = useEmailStore((s) => selectedMailboxId ? s.threadErrors[selectedMailboxId] : undefined);
  const threadLoading = useEmailStore((s) => selectedMailboxId ? s.loading[`threads_${selectedMailboxId}`] === true : false);
  const categoryFilter = useEmailStore((s) => s.categoryFilter);
  const setCategoryFilter = useEmailStore((s) => s.setCategoryFilter);
  const searchMessages = useEmailStore((s) => s.searchMessages);

  const reloadThreads = useCallback((mailboxId: number) => {
    loadThreads(mailboxId, PAGE_SIZE).catch(() => {});
  }, [loadThreads]);
  const rowMenu = useEmailRowMenu({ onReload: reloadThreads });
  const { removingIds, hiddenIds } = rowMenu;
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
    rowMenu.resetRemoved();
  }, [selectedMailboxId]);

  // Load threads when mailbox OR the smart-category filter changes.
  // (setCategoryFilter clears the thread cache, so this reload repopulates it.)
  useEffect(() => {
    if (!selectedMailboxId) return;
    loadThreads(selectedMailboxId, PAGE_SIZE).catch(() => {});
  }, [selectedMailboxId, categoryFilter]);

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
        {!overrideThreads && <EmailLayoutToggle />}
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
                      onContextMenu={(e) => rowMenu.openMessageMenu(msg, e)}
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
                      onContextMenu={(e) => rowMenu.openThreadMenu(thread, e)}
                    />
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>

      <ContextMenu state={rowMenu.state} onClose={rowMenu.close} />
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
