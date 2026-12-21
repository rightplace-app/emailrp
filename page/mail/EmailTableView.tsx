// The mailbox as a table: one row per conversation, with views, filters and
// the user's own columns. Filters, sort and search run over the whole mailbox
// (`listTable`), not over the rows loaded so far. The Open button in the subject
// opens the conversation; the user's own columns are edited in place.
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { Search } from "lucide-react";
import { Button, ContextMenu, useToast } from "@rightplace/ui";
import { SmartTable, type ColumnDef } from "@rightplace/smart-table";
import EmailLayoutToggle from "./components/EmailLayoutToggle";
import { useEmailRowMenu } from "./hooks/useEmailRowMenu";
import { useEmailShortcuts } from "./hooks/useEmailShortcuts";
import { contextAttr, threadContext } from "./lib/copyContext";
import { callEmail } from "./lib/emailMethods";
import { decodeMimeHeader } from "./lib/emailUtils";
import { clearSnippetQueue } from "./lib/snippetQueue";
import { searchQueryAtom, selectedAccountIdAtom, selectedMailboxIdAtom, selectedMessageIdAtom, selectedThreadIdAtom } from "./stores/emailAtoms";
import { useEmailStore, type Tag } from "./stores/emailStore";
import { customColumn, mailColumns, VIEW_PRESETS } from "./table/columns";
import SenderModal from "./table/SenderModal";
import TableSelectionBar from "./table/TableSelectionBar";
import { isCustomColumn, type TableColumn, type TableThread } from "./table/types";
import { useTableColumns, useTableThreads } from "./table/useTableThreads";
import { useTableViews } from "./table/useTableViews";
import "./table/email-table.css";

const ROW_HEIGHT = 36;
const MIN_SEARCH_CHARS = 2;
/** SmartTable's row key is a string. */
type Row = TableThread & { key: string };

export default function EmailTableView({ onOpen }: { onOpen: () => void }) {
  const mailboxId = useAtomValue(selectedMailboxIdAtom);
  const accountId = useAtomValue(selectedAccountIdAtom);
  const [selectedThreadId, setSelectedThreadId] = useAtom(selectedThreadIdAtom);
  const setSelectedMessageId = useSetAtom(selectedMessageIdAtom);
  const [searchText, setSearchText] = useAtom(searchQueryAtom);
  const showToast = useToast();
  const loadTags = useEmailStore((s) => s.loadTags);
  const loadThreads = useEmailStore((s) => s.loadThreads);

  // ── Query ───────────────────────────────────────────────────────
  const { views, activeId, setViews, setActiveId } = useTableViews();
  const active = views.find((v) => v.id === activeId);
  const [search, setSearch] = useState("");
  useEffect(() => {
    const text = searchText.trim();
    const timer = setTimeout(() => setSearch(text.length >= MIN_SEARCH_CHARS ? text : ""), 250);
    return () => clearTimeout(timer);
  }, [searchText]);
  const { rows, total, loading, error, loadMore, reload, patch, keep, release } = useTableThreads({
    mailboxId, search, filters: active?.filters ?? [], sort: active?.sort ?? null,
  });

  // The words may be in mail that is not on this device: ask the server too, then read again.
  const [serverSearching, setServerSearching] = useState(false);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    if (!search || mailboxId == null || accountId == null) return;
    let stale = false;
    const timer = setTimeout(() => {
      setServerSearching(true);
      callEmail("searchServer", { accountId, mailboxId, query: search, limit: 50 })
        .then(() => { if (!stale) reloadRef.current(); })
        .catch(() => {}) // Best effort: the local rows stay.
        .finally(() => { if (!stale) setServerSearching(false); });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
      setServerSearching(false);
    };
  }, [search, mailboxId, accountId]);

  const open = useCallback((threadId: number) => {
    setSelectedMessageId(null);
    setSelectedThreadId(threadId);
    // The open message is marked read in the mail store; show it at once.
    keep(threadId);
    patch(threadId, { hasUnread: false });
    onOpen();
  }, [setSelectedMessageId, setSelectedThreadId, keep, patch, onOpen]);

  const [sender, setSender] = useState<{ address: string; name: string | null } | null>(null);
  const openSender = useCallback((row: TableThread) => {
    if (row.fromAddress) setSender({ address: row.fromAddress, name: row.fromName });
  }, []);

  // ── Columns ─────────────────────────────────────────────────────
  const { columns: own, error: columnsError, reload: reloadColumns } = useTableColumns(reload);
  const [tags, setTags] = useState<Tag[]>([]);
  useEffect(() => {
    if (accountId == null) return setTags([]);
    loadTags(accountId).then(setTags).catch(() => setTags([]));
  }, [accountId, loadTags]);
  const columns = useMemo(
    () => [...mailColumns(tags.map((t) => t.name), open, openSender), ...(own ?? []).map(customColumn)] as unknown as ColumnDef<Row>[],
    [tags, own, open, openSender],
  );
  const failed = useCallback((title: string, err: unknown) => {
    showToast({ title, message: String(err instanceof Error ? err.message : err), severity: "error" });
  }, [showToast]);
  const columnFields = (def: Partial<ColumnDef<Row>>) => ({
    ...(def.header?.trim() ? { name: def.header.trim() } : {}),
    ...(def.editType ? { type: def.editType } : {}),
    ...(def.editOptions ? { options: def.editOptions.filter((o) => o.trim()) } : {}),
    ...(def.numberFormat ? { numberFormat: def.numberFormat } : {}),
  });
  const addColumn = useCallback(async (def: Partial<ColumnDef<Row>>) => {
    try {
      await callEmail<TableColumn>("saveTableColumn", columnFields(def));
      await reloadColumns();
    } catch (err) {
      failed("Couldn't add the column", err);
    }
  }, [reloadColumns, failed]);
  const updateColumn = useCallback(async (id: string, def: Partial<ColumnDef<Row>>) => {
    if (!isCustomColumn(id)) return; // A mail column's name and width belong to the view.
    try {
      await callEmail<TableColumn>("saveTableColumn", { id, ...columnFields(def) });
      await reloadColumns();
    } catch (err) {
      failed("Couldn't change the column", err);
    }
  }, [reloadColumns, failed]);
  const deleteColumn = useCallback(async (id: string) => {
    try {
      await callEmail("deleteTableColumn", { id });
      await reloadColumns();
      reloadRef.current();
    } catch (err) {
      failed("Couldn't delete the column", err);
    }
  }, [reloadColumns, failed]);

  const [resetChangesKey, setResetChangesKey] = useState(0);
  const editCell = useCallback(async (key: string, columnId: string, value: unknown) => {
    if (!isCustomColumn(columnId)) return;
    const threadId = Number(key);
    const row = rows.find((r) => r.id === threadId);
    if (!row) return;
    try {
      const saved = await callEmail<{ value: string | null }>("setTableValue", {
        threadId, columnId, value: value === undefined || value === "" ? null : value,
      });
      patch(threadId, { values: { ...row.values, [columnId]: saved.value } });
    } catch (err) {
      failed("Couldn't save the value", err);
    } finally {
      setResetChangesKey((n) => n + 1);
    }
  }, [rows, patch, failed]);

  // ── Selection, opening and the row menu ─────────────────────────
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const onReload = useCallback((id: number) => {
    release();
    reloadRef.current();
    loadThreads(id, 50, undefined, { force: true }).catch(() => {});
  }, [loadThreads, release]);
  const menu = useEmailRowMenu({ onReload, onThreadPatch: patch });
  const { hiddenIds, removingIds, resetRemoved, openThreadMenu } = menu;
  const data = useMemo<Row[]>(
    () => rows.filter((r) => !hiddenIds.has(r.id)).map((r) => ({ ...r, key: String(r.id) })),
    [rows, hiddenIds],
  );

  // Another mailbox: nothing of the old one stays selected or queued.
  const shownMailbox = useRef(mailboxId);
  useEffect(() => {
    if (shownMailbox.current === mailboxId) return;
    shownMailbox.current = mailboxId;
    setTicked(new Set());
    setSelectedThreadId(null);
    setSelectedMessageId(null);
    clearSnippetQueue();
    resetRemoved();
  }, [mailboxId, resetRemoved, setSelectedThreadId, setSelectedMessageId]);

  const step = (by: number) => {
    const at = data.findIndex((r) => r.id === selectedThreadId);
    const next = data[at + by];
    if (next) open(next.id);
  };
  useEmailShortcuts("list", { nextMessage: () => step(1), prevMessage: () => step(-1), openMessage: onOpen });

  /** The mail cell under the pointer; the user's own columns keep the table's own behaviour. */
  const mailRowAt = (event: MouseEvent): Row | undefined => {
    const cell = event.target instanceof Element ? event.target.closest<HTMLElement>("td[data-row-key]") : null;
    if (!cell || isCustomColumn(cell.dataset.colId ?? "")) return undefined;
    return data.find((r) => r.key === cell.dataset.rowKey);
  };

  const bodyRef = useRef<HTMLDivElement>(null);
  const onScroll = useCallback((top: number) => {
    const height = bodyRef.current?.clientHeight ?? 0;
    if (top + height > data.length * ROW_HEIGHT - 20 * ROW_HEIGHT) void loadMore();
  }, [data.length, loadMore]);
  const tickedIds = useMemo(() => [...ticked].map(Number), [ticked]);

  if (mailboxId == null) {
    return (
      <div className="comp-email-table flex h-full items-center justify-center">
        <p className="opacity-70">Select a mailbox</p>
      </div>
    );
  }

  return (
    <div className="comp-email-table flex h-full min-w-0 flex-col">
      <div
        className="comp-email-table__bar flex shrink-0 items-center gap-2 border-b-[0.5px] border-border px-2.5"
        style={{ height: "var(--toolbar-height)" }}
      >
        <EmailLayoutToggle />
        <Search size={13} className="shrink-0 opacity-70" />
        <input
          type="text"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Search messages..."
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          className="comp-email-message-list__search-input comp-email-table__search min-w-0 flex-1 bg-transparent outline-none placeholder:opacity-70"
        />
        {serverSearching && <span className="comp-email-table__search-status shrink-0 opacity-70">Searching server…</span>}
        <span className="comp-email-table__total shrink-0 tabular-nums opacity-70">
          {total.toLocaleString()} {total === 1 ? "conversation" : "conversations"}
        </span>
      </div>

      {(error ?? columnsError) && (
        <div role="alert" className="comp-email-table__error flex shrink-0 items-center gap-2 border-b-[0.5px] border-border px-2.5 py-1.5">
          <span className="min-w-0 flex-1 truncate">{error ?? columnsError}</span>
          <Button size="sm" variant="outline" onClick={() => { reload(); void reloadColumns(); }}>Retry</Button>
        </div>
      )}

      {ticked.size > 0 && (
        <TableSelectionBar threadIds={tickedIds} mailboxId={mailboxId} onClear={() => setTicked(new Set())} onDone={() => { release(); reload(); }} />
      )}

      <div
        ref={bodyRef}
        className="comp-email-table__body min-h-0 flex-1"
        onContextMenuCapture={(event) => {
          const row = mailRowAt(event);
          if (!row) return;
          event.stopPropagation();
          openThreadMenu(row, event);
        }}
      >
        {/* The columns come first: a view must not lose a column that is still loading. */}
        {own && (
          <SmartTable<Row>
            data={data}
            columns={columns}
            rowKey="key"
            fitParent borderless virtualized rowHeight={ROW_HEIGHT}
            sortable serverSort filterable serverFilter resizable reorderable
            views controlledViews={views} activeViewId={activeId} onViewsChange={setViews} onActiveViewIdChange={setActiveId}
            newViewPresets={VIEW_PRESETS}
            showToolbar showFooter showFooterStats={false}
            editable trackChanges={false} resetChangesKey={resetChangesKey} onCellEdit={(key, id, value) => void editCell(key, id, value)}
            allowAddColumn onAddColumn={(_near, _side, def) => void addColumn(def)}
            onColumnUpdate={(id, def) => void updateColumn(id, def)}
            onColumnDelete={(id) => void deleteColumn(id)}
            selectable selectedKeys={ticked} onSelectionChange={setTicked}
            onScrollChange={onScroll}
            loading={loading}
            emptyMessage={loading ? "Loading…" : search || active?.filters.length ? "No conversations match." : "No conversations"}
            rowClassName={(row) =>
              removingIds.has(row.id) ? "comp-email-table__row--removing opacity-70"
                : row.id === selectedThreadId ? "comp-email-table__row--open" : ""}
            rowAnchor={(row) => {
              const subject = decodeMimeHeader(row.subject) || "(no subject)";
              return {
                type: "email.thread", label: subject, source: String(row.mailboxId),
                context: contextAttr(threadContext(row, subject))["data-rp-context"],
              };
            }}
          />
        )}
      </div>
      {sender && (
        <SenderModal
          key={sender.address}
          address={sender.address}
          name={sender.name}
          mailboxId={mailboxId}
          onClose={() => setSender(null)}
          onOpenThread={(threadId) => { setSender(null); open(threadId); }}
          onFindAll={() => { setSender(null); setSearchText(sender.address); }}
        />
      )}
      <ContextMenu state={menu.state} onClose={menu.close} />
    </div>
  );
}
