// The table's columns: the mail's own, and the ones the user added.
import { useEffect, useRef } from "react";
import { Check, Paperclip, Pin } from "lucide-react";
import type { ColumnDef, TableView, TableViewPreset } from "@rightplace/smart-table";
import { decodeMimeHeader, parseAddressArray, senderName } from "../lib/emailUtils";
import { formatDate, stripHtml } from "../lib/rowText";
import { enqueueSnippetPrefetch } from "../lib/snippetQueue";
import type { TableColumn, TableThread } from "./types";

type Column = ColumnDef<TableThread>;

const CATEGORY_LABEL: Record<string, string> = { person: "People", notification: "Notifications", newsletter: "Newsletters" };

/** The message's first words. A row whose body is not here yet asks for it when it is seen. */
function PreviewCell({ row }: { row: TableThread }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !row.snippetStale) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      enqueueSnippetPrefetch(row.id, row.mailboxId);
      observer.disconnect();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [row.id, row.mailboxId, row.snippetStale]);
  return (
    <span ref={ref} className="comp-email-table__preview block truncate text-foreground/70">
      {row.snippet && row.snippet !== row.subject ? stripHtml(row.snippet) : "\u2026"}
    </span>
  );
}

const readOnly = { editable: false, deletable: false } as const;

/** A cell's Open button: the only way the mouse opens a conversation or a sender
 *  from the table (owner, 2026-12-21). It shows while its cell is hovered; it
 *  keeps its space, or with `floating` sits over the end of the text. */
function OpenButton({ label, floating, onOpen }: { label: string; floating?: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`comp-email-table__open ${floating ? "comp-email-table__open--floating" : ""}`}
      onClick={(event) => { event.stopPropagation(); onOpen(); }}
      onDoubleClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      Open
    </button>
  );
}

const addresses = (raw: string | null) => parseAddressArray(raw).join(", ");

export function mailColumns(
  tagNames: string[],
  onOpen: (threadId: number) => void,
  onOpenSender: (row: TableThread) => void,
): Column[] {
  return [
    {
      ...readOnly, id: "from", header: "From", width: 200, sortable: true, hideable: false,
      accessorFn: (row) => senderName(row.fromName, row.fromAddress),
      cell: ({ value, row }) => (
        <span className="comp-email-table__from relative flex w-full items-center gap-2 min-w-0" title={row.fromAddress ?? undefined}>
          <span className={`comp-email-table__unread-dot size-1.5 shrink-0 rounded-full ${row.hasUnread ? "bg-primary" : ""}`} />
          <span className={`truncate ${row.hasUnread ? "font-semibold" : ""}`}>{String(value)}</span>
          {row.fromAddress && <OpenButton label="Open sender" floating onOpen={() => onOpenSender(row)} />}
        </span>
      ),
    },
    {
      ...readOnly, id: "subject", header: "Subject", width: 340, sortable: true, hideable: false,
      accessorFn: (row) => decodeMimeHeader(row.subject) || "(no subject)",
      cell: ({ value, row }) => (
        <span className="comp-email-table__subject-cell flex w-full min-w-0 items-center gap-2">
          <span className={`comp-email-table__subject min-w-0 flex-1 truncate ${row.hasUnread ? "font-semibold" : ""}`}>{String(value)}</span>
          <OpenButton label="Open conversation" onOpen={() => onOpen(row.id)} />
        </span>
      ),
    },
    {
      ...readOnly, id: "preview", header: "Preview", width: 320, sortable: false, filterable: false,
      accessorFn: (row) => (row.snippet ? stripHtml(row.snippet) : ""),
      cell: ({ row }) => <PreviewCell row={row} />,
    },
    {
      ...readOnly, id: "date", header: "Date", width: 190, sortable: true, filterType: "date-range",
      accessorKey: "latestDate",
      cell: ({ row }) => (
        <span className="comp-email-table__date tabular-nums" title={row.latestDate ? new Date(row.latestDate).toLocaleString() : undefined}>
          {formatDate(row.latestDate)}
        </span>
      ),
      copyDisplayFn: (value) => (value ? new Date(String(value)).toLocaleString() : ""),
    },
    { ...readOnly, id: "to", header: "To", width: 200, sortable: false, defaultHidden: true, accessorFn: (row) => addresses(row.toAddresses) },
    { ...readOnly, id: "cc", header: "Cc", width: 180, sortable: false, accessorFn: (row) => addresses(row.ccAddresses) },
    { ...readOnly, id: "bcc", header: "Bcc", width: 180, sortable: false, accessorFn: (row) => addresses(row.bccAddresses) },
    {
      ...readOnly, id: "attachments", header: "Attachment", width: 120, sortable: false, align: "center",
      filterType: "multi-select", filterOptions: ["With attachment", "No attachment"],
      accessorFn: (row) => (row.hasAttachments ? "With attachment" : ""),
      cell: ({ row }) => (row.hasAttachments ? <Paperclip size={13} aria-label="Has attachment" /> : null),
    },
    {
      ...readOnly, id: "tags", header: "Tags", width: 150, sortable: false,
      filterType: "multi-select", filterOptions: tagNames,
      accessorFn: (row) => row.tags.map((t) => t.name).join(", "),
      cell: ({ row }) => (
        <span className="comp-email-table__tags flex gap-2 overflow-hidden">
          {row.tags.map((t) => (
            <span key={t.id} className="comp-email-table__tag inline-flex items-center gap-1 whitespace-nowrap">
              <span className="size-2 rounded-full bg-muted-foreground" style={t.color ? { backgroundColor: t.color } : undefined} />
              {t.name}
            </span>
          ))}
        </span>
      ),
    },
    {
      ...readOnly, id: "status", header: "Status", width: 100, sortable: true, defaultHidden: true,
      filterType: "multi-select", filterOptions: ["Unread", "Read"],
      accessorFn: (row) => (row.hasUnread ? "Unread" : "Read"),
    },
    {
      ...readOnly, id: "pinned", header: "Pinned", width: 90, sortable: true, defaultHidden: true, align: "center",
      filterType: "multi-select", filterOptions: ["Pinned", "Not pinned"],
      accessorFn: (row) => (row.isFlagged ? "Pinned" : ""),
      cell: ({ row }) => (row.isFlagged ? <Pin size={13} className="rotate-45 fill-amber-500 text-amber-500" aria-label="Pinned" /> : null),
    },
    {
      ...readOnly, id: "messages", header: "Messages", width: 100, sortable: true, defaultHidden: true, align: "right",
      filterType: "comparison", accessorKey: "msgCount",
    },
    {
      ...readOnly, id: "category", header: "Category", width: 120, sortable: false, defaultHidden: true,
      filterType: "multi-select", filterOptions: ["People", "Notifications", "Newsletters"],
      accessorFn: (row) => CATEGORY_LABEL[row.category ?? ""] ?? "",
    },
  ];
}

const FILTER_TYPE: Record<string, Column["filterType"]> = {
  number: "comparison", date: "date-range", datetime: "date-range", select: "multi-select", boolean: "multi-select",
};

export function customColumn(column: TableColumn): Column {
  const { id, type } = column;
  return {
    id, header: column.name, width: 150, sortable: true, editable: true, deletable: true, editType: type,
    filterable: type !== "color",
    filterType: FILTER_TYPE[type],
    ...(type === "select" ? { editOptions: column.options, filterOptions: column.options } : {}),
    ...(type === "boolean" ? {
      filterOptions: ["Yes", "No"],
      cell: ({ value }: { value: unknown }) => (value ? <Check size={14} aria-label="Yes" /> : null),
    } : {}),
    ...(type === "number" ? { align: "right" as const, numberFormat: column.numberFormat ?? undefined } : {}),
    accessorFn: (row) => {
      const value = row.values[id] ?? null;
      if (type === "boolean") return value === "true";
      if (type === "number") return value == null ? "" : Number(value);
      return value ?? "";
    },
  };
}

const HIDDEN = ["status", "pinned", "messages", "category", "to"];

function view(id: string, label: string, filters: TableView["filters"]): TableView {
  return {
    id, label, filters, sort: null, columnOrder: ["from", "subject", "preview", "date", "cc", "bcc", "attachments", "tags"],
    columnWidths: {}, pinState: {}, hiddenColumns: HIDDEN,
  };
}

/** The views a new table starts with. */
export const defaultViews = (): TableView[] => [
  view("all", "All mail", []),
  view("unread", "Unread", [{ columnId: "status", value: "Unread" }]),
  view("people", "People", [{ columnId: "category", value: "People" }]),
];

/** Starting points offered when the user adds a view. */
export const VIEW_PRESETS: TableViewPreset[] = [
  { id: "unread", label: "Unread", description: "Conversations with unread mail", filters: [{ columnId: "status", value: "Unread" }] },
  { id: "pinned", label: "Pinned", description: "Conversations you pinned", filters: [{ columnId: "pinned", value: "Pinned" }] },
  { id: "attachments", label: "With attachments", description: "Conversations with a file", filters: [{ columnId: "attachments", value: "With attachment" }] },
];
