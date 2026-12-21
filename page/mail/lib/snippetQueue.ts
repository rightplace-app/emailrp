import { useEmailStore } from "../stores/emailStore";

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
const listeners = new Set<(threadId: number, snippet: string) => void>();

/** Hear each preview as it loads (the table keeps its own rows). */
export function onSnippetLoaded(listener: (threadId: number, snippet: string) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function enqueueSnippetPrefetch(threadId: number, mailboxId: number) {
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
    .prefetchSnippets(mailboxId, ids, (threadId, snippet) => {
      for (const listener of listeners) listener(threadId, snippet);
    })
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

export function clearSnippetQueue() {
  snippetQueue.clear();
  snippetTried.clear();
  if (snippetFlushTimer) {
    clearTimeout(snippetFlushTimer);
    snippetFlushTimer = null;
  }
  snippetMailboxId = null;
}
