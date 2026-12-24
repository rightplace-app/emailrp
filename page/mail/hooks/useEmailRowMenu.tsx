// The right-click menu of a mail row, shared by the list and the table view:
// reply, flags, spam, archive, category, tags, copy context, delete. Moved out
// of EmailMessageList.tsx unchanged; what a view does with a changed or removed
// row comes in through its options.
import { useCallback, useEffect, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { Archive, Eye, EyeOff, Forward, Pin, PinOff, Reply, Send, ShieldAlert, SlidersHorizontal, Tag as TagIcon, Trash2 } from "lucide-react";
import { CopyContextIcon } from "../CopyContextIcon";
import { useConfirm, useToast, type ContextMenuItem, type ContextMenuState } from "@rightplace/ui";
import { uiStore } from "../../settings/desktopPreferences";
import { callEmail } from "../lib/emailMethods";
import { copyContext, messageContext, threadContext, type ContextRequest } from "../lib/copyContext";
import { decodeMimeHeader } from "../lib/emailUtils";
import { projectEmailThreadsAtom, selectedAccountIdAtom, selectedMailboxIdAtom } from "../stores/emailAtoms";
import { useEmailStore, type Message, type Tag, type Thread } from "../stores/emailStore";
import { useOpenCompose } from "./useOpenCompose";

interface Options {
  /** The mailbox's rows changed in a way only a reload shows. */
  onReload?: (mailboxId: number) => void;
  /** A row changed at once, before the mail store reports it. */
  onThreadPatch?: (threadId: number, patch: Partial<Thread>) => void;
}

/** What the menu needs from a mouse event (the table reads its rows from the DOM). */
type MenuEvent = Pick<React.MouseEvent, "clientX" | "clientY" | "preventDefault">;

export function useEmailRowMenu({ onReload, onThreadPatch }: Options) {
  const openCompose = useOpenCompose();
  const selectedMailboxId = useAtomValue(selectedMailboxIdAtom);
  const selectedAccountId = useAtomValue(selectedAccountIdAtom);
  const setProjectEmailThreads = useSetAtom(projectEmailThreadsAtom);
  const setFlags = useEmailStore((s) => s.setFlags);
  const moveMessages = useEmailStore((s) => s.moveMessages);
  const archiveMessages = useEmailStore((s) => s.archiveMessages);
  const deleteMessages = useEmailStore((s) => s.deleteMessages);
  const confirm = useConfirm();
  const showToast = useToast();
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);

  // Optimistic removal: on archive/delete a row slides out immediately and is
  // dropped from the list, assuming the op succeeds. If it fails, the row is
  // restored and an error toast is shown.
  const [removingIds, setRemovingIds] = useState<Set<number>>(new Set());
  const [hiddenIds, setHiddenIds] = useState<Set<number>>(new Set());
  const resetRemoved = useCallback(() => {
    setRemovingIds(new Set());
    setHiddenIds(new Set());
  }, []);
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
      onThreadPatch?.(threadId, patch);
      setProjectEmailThreads((prev) =>
        prev.map((t) => t.id === threadId ? { ...t, ...patch } : t)
      );
    },
    [selectedMailboxId, setProjectEmailThreads, onThreadPatch],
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
                onReload?.(mailboxId);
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
                icon: CopyContextIcon,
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
    [mailboxes, accountTags, setFlags, moveMessages, archiveMessages, tagMessages, untagMessages, onReload, updateThreadFlags, confirm, deleteMessages, removeThreadOptimistically, showToast],
  );

  // ── Context menu (MessageRow — search results) ──────────────────
  const openMessageMenu = useCallback(
    (msg: Message, e: MenuEvent) => {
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
  const openThreadMenu = useCallback(
    (thread: Thread, e: MenuEvent) => {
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

  const close = useCallback(() => setCtxMenu(null), []);
  return { state: ctxMenu, close, removingIds, hiddenIds, resetRemoved, openMessageMenu, openThreadMenu };
}
