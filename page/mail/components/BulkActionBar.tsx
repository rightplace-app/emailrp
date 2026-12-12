import { useAtom, useAtomValue } from "jotai";
import { Trash2, Archive, MailOpen, Mail } from "lucide-react";
import {
  selectedMessageIdsAtom,
  selectedMailboxIdAtom,
  selectedAccountIdAtom,
} from "../stores/emailAtoms";
import { useEmailStore } from "../stores/emailStore";

export default function BulkActionBar() {
  const [selectedIds, setSelectedIds] = useAtom(selectedMessageIdsAtom);
  const mailboxId = useAtomValue(selectedMailboxIdAtom);
  const accountId = useAtomValue(selectedAccountIdAtom);

  if (selectedIds.size === 0) return null;

  const ids = Array.from(selectedIds);

  const handleMarkRead = () => {
    if (!mailboxId) return;
    useEmailStore
      .getState()
      .setFlags(ids, mailboxId, { isSeen: true });
    setSelectedIds(new Set());
  };

  const handleMarkUnread = () => {
    if (!mailboxId) return;
    useEmailStore
      .getState()
      .setFlags(ids, mailboxId, { isSeen: false });
    setSelectedIds(new Set());
  };

  const handleDelete = () => {
    if (!mailboxId) return;
    useEmailStore.getState().deleteMessages(ids, mailboxId);
    setSelectedIds(new Set());
  };

  const handleArchive = () => {
    if (!mailboxId || !accountId) return;
    const mailboxes = useEmailStore.getState().mailboxes[accountId] || [];
    const archiveMb = mailboxes.find((m) => m.role === "archive");
    if (!archiveMb) return;
    useEmailStore.getState().moveMessages(ids, mailboxId, archiveMb.id);
    setSelectedIds(new Set());
  };

  const btnClass =
    "comp-email-bulk-actions__btn flex items-center justify-center w-7 h-7 rounded hover:bg-muted transition-colors";

  return (
    <div className="comp-email-bulk-actions flex items-center gap-2 px-3 py-1.5 bg-muted/50 border-b border-border">
      <span className="comp-email-bulk-actions__count text-xs font-medium">
        {selectedIds.size} selected
      </span>
      <button
        className="comp-email-bulk-actions__deselect text-xs text-muted-foreground hover:text-foreground"
        onClick={() => setSelectedIds(new Set())}
      >
        Deselect
      </button>
      <div className="flex-1" />
      <button
        className={`${btnClass} comp-email-bulk-actions__mark-read`}
        onClick={handleMarkRead}
        title="Mark Read"
      >
        <MailOpen size={14} />
      </button>
      <button
        className={`${btnClass} comp-email-bulk-actions__mark-unread`}
        onClick={handleMarkUnread}
        title="Mark Unread"
      >
        <Mail size={14} />
      </button>
      <button
        className={`${btnClass} comp-email-bulk-actions__archive`}
        onClick={handleArchive}
        title="Archive"
      >
        <Archive size={14} />
      </button>
      <button
        className={`${btnClass} comp-email-bulk-actions__delete`}
        onClick={handleDelete}
        title="Delete"
      >
        <Trash2 size={14} />
      </button>
    </div>
  );
}
