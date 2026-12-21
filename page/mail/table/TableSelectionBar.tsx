// Actions on the conversations ticked in the table.
import { useState } from "react";
import { Archive, Mail, MailOpen, Trash2 } from "lucide-react";
import { useConfirm, useToast } from "@rightplace/ui";
import { uiStore } from "../../settings/desktopPreferences";
import { callEmail } from "../lib/emailMethods";
import { useEmailStore, type Message } from "../stores/emailStore";

interface Props {
  threadIds: number[];
  mailboxId: number;
  onClear: () => void;
  onDone: () => void;
}

async function messagesOf(mailboxId: number, threadIds: number[]): Promise<number[]> {
  const ids: number[] = [];
  for (const threadId of threadIds) {
    const messages = await callEmail<Message[]>("listMessages", { mailboxId, threadId, limit: 200 });
    ids.push(...messages.map((m) => m.id));
  }
  return ids;
}

export default function TableSelectionBar({ threadIds, mailboxId, onClear, onDone }: Props) {
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const showToast = useToast();
  const { setFlags, archiveMessages, deleteMessages } = useEmailStore.getState();

  const run = async (what: string, op: (ids: number[]) => Promise<void>) => {
    setBusy(true);
    try {
      const ids = await messagesOf(mailboxId, threadIds);
      if (ids.length > 0) await op(ids);
      onClear();
    } catch (err) {
      showToast({ title: `Couldn't ${what}`, message: String(err), severity: "error" });
    } finally {
      setBusy(false);
      onDone();
    }
  };
  const remove = async () => {
    const count = threadIds.length;
    const ok = await confirm({
      title: count === 1 ? "Delete conversation?" : `Delete ${count} conversations?`,
      description: "Their messages are permanently deleted. This cannot be undone.",
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (ok) await run("delete", (ids) => deleteMessages(ids, mailboxId));
  };

  const action = "comp-email-table-selection__action flex h-6 items-center gap-1.5 rounded px-2 hover:bg-foreground/10 disabled:opacity-70";
  return (
    <div className="comp-email-table-selection flex items-center gap-1 px-2.5 border-b-[0.5px] border-border" style={{ height: "var(--toolbar-height)" }}>
      <span className="comp-email-table-selection__count mr-1 tabular-nums">{threadIds.length} selected</span>
      <button type="button" disabled={busy} className={action} onClick={() => void run("mark as read", (ids) => setFlags(ids, mailboxId, { isSeen: true }))}>
        <MailOpen size={13} />Mark as read
      </button>
      <button type="button" disabled={busy} className={action} onClick={() => void run("mark as unread", (ids) => setFlags(ids, mailboxId, { isSeen: false }))}>
        <Mail size={13} />Mark as unread
      </button>
      <button type="button" disabled={busy} className={action} onClick={() => void run("archive", (ids) => archiveMessages(ids, mailboxId))}>
        <Archive size={13} />Archive
      </button>
      {uiStore.get("app_prefs", "rp:emailEnableDelete") === "1" && (
        <button type="button" disabled={busy} className={action} onClick={() => void remove()}>
          <Trash2 size={13} />Delete
        </button>
      )}
      <div className="grow" />
      <button type="button" className={action} onClick={onClear}>Deselect</button>
    </div>
  );
}
