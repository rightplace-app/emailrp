// Rows of the table: pages of `listTable` for one query, appended as the user
// scrolls and read again when the mail or the Applet's columns change.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FilterState, SortState } from "@rightplace/smart-table";
import { callEmail } from "../lib/emailMethods";
import { emailCtx, listen } from "../lib/host";
import { onSnippetLoaded } from "../lib/snippetQueue";
import type { TableColumn, TableThread } from "./types";

const PAGE = 100;
const MAX_PAGE = 200;
/** Mail sync reports many small changes; the table reads again at most this often. */
const RELOAD_EVERY_MS = 2000;

interface Page {
  threads: TableThread[];
  total: number;
}

export interface TableQuery {
  mailboxId: number | null;
  search: string;
  filters: FilterState[];
  sort: SortState | null;
}

/** A day range in the user's time zone as the instants the mail dates compare with. */
function dayRange(value: string): string {
  const [from, to] = value.split("~");
  const at = (day: string | undefined, time: string) => {
    if (!day) return "";
    const date = new Date(`${day}T${time}`);
    return Number.isNaN(date.getTime()) ? "" : date.toISOString().replace(/\.\d+Z$/, "+00:00");
  };
  return `${at(from, "00:00:00")}~${at(to, "23:59:59")}`;
}

export function useTableThreads(query: TableQuery) {
  const { mailboxId } = query;
  // The query as one value: the table rebuilds its filter arrays on every save of a view.
  const params = useMemo(() => JSON.stringify({
    mailboxId,
    ...(query.search ? { search: query.search } : {}),
    filters: query.filters
      .filter((f) => f.value)
      .map((f) => ({ columnId: f.columnId, value: f.columnId === "date" ? dayRange(f.value) : f.value })),
    ...(query.sort?.direction ? { sort: { columnId: query.sort.columnId, direction: query.sort.direction } } : {}),
  }), [mailboxId, query.search, query.filters, query.sort]);

  const [rows, setRows] = useState<TableThread[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const generation = useRef(0);
  const appending = useRef(false);
  /** Rows opened under this query. Opening one marks it read, which may take it
   *  out of an "Unread" view; it keeps its place until the query changes. */
  const kept = useRef(new Set<number>());
  /** Shown rows the query no longer returns; they do not count in a page's offset. */
  const extra = useRef(0);

  const fetchPage = useCallback((offset: number, limit: number) =>
    callEmail<Page>("listTable", { ...(JSON.parse(params) as Record<string, unknown>), offset, limit }), [params]);

  /** Read the first `count` rows again, replacing what is shown. */
  const read = useCallback(async (count: number) => {
    const mine = ++generation.current;
    appending.current = false;
    setLoading(true);
    try {
      const next: TableThread[] = [];
      let found = 0;
      do {
        const page = await fetchPage(next.length, Math.min(MAX_PAGE, count - next.length));
        if (generation.current !== mine) return;
        found = page.total;
        next.push(...page.threads);
        if (page.threads.length === 0) break;
      } while (next.length < Math.min(count, found));
      const seen = new Set<number>();
      const fresh = next.filter((t) => !seen.has(t.id) && !!seen.add(t.id));
      rowsRef.current.forEach((row, index) => {
        if (kept.current.has(row.id) && !seen.has(row.id)) fresh.splice(index, 0, row);
      });
      extra.current = fresh.length - seen.size;
      setRows(fresh);
      setTotal(found);
      setError(null);
    } catch (err) {
      if (generation.current === mine) setError(String(err instanceof Error ? err.message : err));
    } finally {
      if (generation.current === mine) setLoading(false);
    }
  }, [fetchPage]);

  useEffect(() => {
    kept.current.clear();
    if (mailboxId == null) {
      generation.current++;
      setRows([]);
      setTotal(0);
      return;
    }
    void read(PAGE);
  }, [mailboxId, read]);

  const loadMore = useCallback(async () => {
    const have = rowsRef.current.length - extra.current;
    if (appending.current || loading || have === 0 || have >= total) return;
    appending.current = true;
    const mine = generation.current;
    try {
      const page = await fetchPage(have, PAGE);
      if (generation.current !== mine) return;
      setRows((prev) => {
        const ids = new Set(prev.map((t) => t.id));
        return [...prev, ...page.threads.filter((t) => !ids.has(t.id))];
      });
      setTotal(page.total);
    } catch (err) {
      console.warn("[email] table page failed:", err);
    } finally {
      if (generation.current === mine) appending.current = false;
    }
  }, [fetchPage, loading, total]);

  const reload = useCallback(() => {
    if (mailboxId != null) void read(Math.max(PAGE, rowsRef.current.length));
  }, [mailboxId, read]);

  const patch = useCallback((threadId: number, change: Partial<TableThread>) => {
    setRows((prev) => prev.map((t) => (t.id === threadId ? { ...t, ...change } : t)));
  }, []);

  const keep = useCallback((threadId: number) => { kept.current.add(threadId); }, []);
  const release = useCallback(() => kept.current.clear(), []);

  useEffect(() => onSnippetLoaded((id, snippet) => patch(id, { snippet, snippetStale: false })), [patch]);

  // Mail changed: read again, at most every RELOAD_EVERY_MS.
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let last = 0;
    const soon = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        last = Date.now();
        reloadRef.current();
      }, Math.max(300, last + RELOAD_EVERY_MS - Date.now()));
    };
    const off = listen<{ type?: string; mailboxId?: number; mailboxIds?: number[] }>("email-patch", ({ payload }) => {
      if (!payload || mailboxId == null) return;
      if (payload.type === "EmailDataChanged") {
        if (!payload.mailboxIds?.length || payload.mailboxIds.includes(mailboxId)) soon();
      } else if ((payload.type === "EmailNewMessages" || payload.type === "EmailFlagsChanged") && payload.mailboxId === mailboxId) {
        soon();
      }
    });
    return () => {
      if (timer) clearTimeout(timer);
      void off.then((fn) => fn());
    };
  }, [mailboxId]);

  return { rows, total, loading, error, loadMore, reload, patch, keep, release };
}

/** The Applet's own columns, kept current with other devices and with agents. */
export function useTableColumns(onOutsideChange: () => void) {
  const [columns, setColumns] = useState<TableColumn[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setColumns(await callEmail<TableColumn[]>("listTableColumns"));
      setError(null);
    } catch (err) {
      setColumns((prev) => prev ?? []);
      setError(String(err instanceof Error ? err.message : err));
    }
  }, []);
  const changed = useRef(onOutsideChange);
  changed.current = onOutsideChange;
  useEffect(() => {
    void reload();
    const refresh = () => {
      void reload();
      changed.current();
    };
    const sdk = emailCtx().sdk as unknown as {
      dataChanges?: { subscribe(cb: () => void): Promise<() => void> };
      resourceSync?: { onChanged?(cb: () => void): Promise<() => void> };
    };
    const offData = sdk.dataChanges?.subscribe(refresh);
    const offSync = sdk.resourceSync?.onChanged?.(refresh);
    return () => {
      void offData?.then((fn) => fn()).catch(() => {});
      void offSync?.then((fn) => fn()).catch(() => {});
    };
  }, [reload]);
  return { columns, error, reload };
}
