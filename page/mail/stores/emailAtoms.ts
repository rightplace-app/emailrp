import type { LinkedMail } from "../lib/linkedMail";
import { atom } from "jotai";
import { uiStore } from "../../settings/desktopPreferences";

// ── Selection Persistence ─────────────────────────────────────────

// One Email Applet holds several accounts. Every mounted Applet has its own jotai
// store (see ../EmailAppletRoot.tsx); its selection is persisted under a key
// of its own Resource, which `selectionKeyAtom` carries.
const LAST_SELECTION_KEY = "rp:email:lastSelection";

/** Persistence key of this mount's selection (`rp:email:lastSelection:<resourceId>`). */
export const selectionKeyAtom = atom<string>(LAST_SELECTION_KEY);

interface LastEmailSelection {
  accountId: number | null;
  mailboxId: number | null;
  threadId: number | null;
}

function readLastSelection(key: string = LAST_SELECTION_KEY): LastEmailSelection {
  try {
    const raw = uiStore.get("app_prefs", key);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        accountId: typeof parsed.accountId === "number" ? parsed.accountId : null,
        mailboxId: typeof parsed.mailboxId === "number" ? parsed.mailboxId : null,
        threadId: typeof parsed.threadId === "number" ? parsed.threadId : null,
      };
    }
  } catch {}
  return { accountId: null, mailboxId: null, threadId: null };
}

export { readLastSelection };

function persistSelection(key: string, partial: Partial<LastEmailSelection>) {
  const current = readLastSelection(key);
  uiStore.set("app_prefs", key, JSON.stringify({ ...current, ...partial }));
}

// ── Selection Atoms ────────────────────────────────────────────────

/** Currently selected account ID (persisted) */
const _selectedAccountIdBase = atom<number | null>(null);
export const selectedAccountIdAtom = atom(
  (get) => get(_selectedAccountIdBase),
  (get, set, value: number | null) => {
    set(_selectedAccountIdBase, value);
    persistSelection(get(selectionKeyAtom), { accountId: value, mailboxId: null, threadId: null });
  }
);

/** Currently selected mailbox ID (persisted) */
const _selectedMailboxIdBase = atom<number | null>(null);
export const selectedMailboxIdAtom = atom(
  (get) => get(_selectedMailboxIdBase),
  (get, set, value: number | null) => {
    set(_selectedMailboxIdBase, value);
    persistSelection(get(selectionKeyAtom), { mailboxId: value, threadId: null });
  }
);

/** Currently selected message ID */
export const selectedMessageIdAtom = atom<number | null>(null);

/**
 * When true, the /messages main pane shows the inbox Overview instead of
 * the list+viewer. Set by the "Overview" row in the Inbox accordion;
 * cleared whenever a mailbox/account is selected.
 */
export const emailOverviewActiveAtom = atom(false);

/** When true, the main pane shows the Errors view (the sidebar's Errors item). */
export const emailErrorsActiveAtom = atom(false);

/** The account whose error the Errors view opens and scrolls to (a footer click). */
export const emailErrorsFocusAtom = atom<{ accountId: number; at: number } | null>(null);

/** Currently selected thread ID (persisted) */
const _selectedThreadIdBase = atom<number | null>(null);
export const selectedThreadIdAtom = atom(
  (get) => get(_selectedThreadIdBase),
  (get, set, value: number | null) => {
    set(_selectedThreadIdBase, value);
    persistSelection(get(selectionKeyAtom), { threadId: value });
  }
);

/**
 * Show one mail by id, as a row of the page's own search result does: no
 * thread selected (so the viewer loads the single mail) and that mail
 * selected, in the account and mailbox that hold it. Nothing is saved, as
 * restoring writes: a mail opened from RightPlace's search is not the place
 * the next visit returns to. An account the Applet does not hold is not shown.
 */
export const openLinkedMailAtom = atom(null, (get, set, { messageId, place }: LinkedMail) => {
  if (place && get(boundAccountIdsAtom).includes(place.accountId)) {
    set(_selectedAccountIdBase, place.accountId);
    set(_selectedMailboxIdBase, place.mailboxId);
  }
  set(emailOverviewActiveAtom, false);
  set(emailErrorsActiveAtom, false);
  set(_selectedThreadIdBase, null);
  set(selectedMessageIdAtom, messageId);
});

/** Account ids of this Email Applet that are connected on this device. */
export const boundAccountIdsAtom = atom<number[]>([]);

/**
 * Bind this mount's store to one Resource and its accounts: set the
 * persistence key, then restore the saved account, mailbox and thread of that
 * Resource (writes the base atoms directly, so restoring does not re-persist).
 * A saved account the Applet no longer holds falls back to its first account.
 */
export const bindSelectionAtom = atom(
  null,
  (_get, set, binding: { resourceId: string; accountIds: number[] }) => {
    const key = `${LAST_SELECTION_KEY}:${binding.resourceId}`;
    set(selectionKeyAtom, key);
    set(boundAccountIdsAtom, binding.accountIds);
    const last = readLastSelection(key);
    const kept = last.accountId != null && binding.accountIds.includes(last.accountId);
    set(_selectedAccountIdBase, kept ? last.accountId : binding.accountIds[0] ?? null);
    set(_selectedMailboxIdBase, kept ? last.mailboxId : null);
    set(_selectedThreadIdBase, kept ? last.threadId : null);
  }
);

/** Update the accounts of a bound store; keeps the selection while its account stays. */
export const setBoundAccountsAtom = atom(
  null,
  (get, set, accountIds: number[]) => {
    set(boundAccountIdsAtom, accountIds);
    const selected = get(_selectedAccountIdBase);
    if (selected == null || !accountIds.includes(selected)) {
      set(_selectedAccountIdBase, accountIds[0] ?? null);
      set(_selectedMailboxIdBase, null);
      set(_selectedThreadIdBase, null);
    }
  }
);

/** Multiple selected message IDs (for bulk operations) */
export const selectedMessageIdsAtom = atom<Set<number>>(new Set<number>());

// ── UI Atoms ───────────────────────────────────────────────────────

/** Whether the compose dialog is open */
export const composeOpenAtom = atom(false);

/** Compose mode: "new", "reply", "replyAll", "forward" */
export const composeModeAtom = atom<"new" | "reply" | "replyAll" | "forward">(
  "new"
);

/** ID of the message being replied to / forwarded */
export const composeReplyToIdAtom = atom<number | null>(null);

/** Recipients a new message starts with (writing to a sender) */
export const composeToAtom = atom<string[]>([]);

/** Current search query */
export const searchQueryAtom = atom("");

/** List filter: show all threads or only unread */
export const emailListFilterAtom = atom<"all" | "unread">("all");

/** Thread conversation view mode */
export const emailViewModeAtom = atom<"list" | "calendar">("list");

/** People filter — empty set = show all; otherwise only messages involving these addresses */
export const emailPeopleFilterAtom = atom<Set<string>>(new Set<string>());

/** Calendar view — persisted split height (top panel) */
const CAL_HEIGHT_KEY = "rp:emailCalendarHeight";
const _calHeightBase = atom<number>(
  (() => {
    const v = uiStore.get("app_prefs", CAL_HEIGHT_KEY);
    const n = Number(v);
    return Number.isFinite(n) && n >= 100 ? n : 280;
  })()
);
export const emailCalendarHeightAtom = atom(
  (get) => get(_calHeightBase),
  (_get, set, value: number) => {
    uiStore.set("app_prefs", CAL_HEIGHT_KEY, String(value));
    set(_calHeightBase, value);
  }
);

/** Calendar view — body position: "bottom" (default) or "top" */
const CAL_BODY_POS_KEY = "rp:emailCalendarBodyPos";
const _calBodyPosBase = atom<"top" | "bottom">(
  (uiStore.get("app_prefs", CAL_BODY_POS_KEY) === "top" ? "top" : "bottom") as "top" | "bottom"
);
export const emailCalendarBodyPosAtom = atom(
  (get) => get(_calBodyPosBase),
  (_get, set, value: "top" | "bottom") => {
    uiStore.set("app_prefs", CAL_BODY_POS_KEY, value);
    set(_calBodyPosBase, value);
  }
);

/** Active content tab in the email viewer: body, attachment, or code */
export type EmailContentTab = "body" | "attachment" | "code";
export const emailContentTabAtom = atom<EmailContentTab>("body");

/** Whether search is active */
export const searchActiveAtom = atom(false);

/** Reading pane position: right, bottom, or hidden */
export const readingPaneAtom = atom<"right" | "bottom" | "hidden">("right");

/** Whether the add-account modal is open */
export const addAccountOpenAtom = atom(false);

// ── Sync Status Atoms ──────────────────────────────────────────────

/** Per-account sync progress (keyed by account_id) */
export const syncProgressAtom = atom<
  Record<
    string,
    {
      accountId: number;
      mailboxId: number;
      phase: string;
      total: number;
      fetched: number;
      percent: number;
    }
  >
>({});

/** Per-account connection status */
export const connectionStatusAtom = atom<
  Record<number, "disconnected" | "connecting" | "connected" | string>
>({});

/** Transient status shown in the messages footer (thread loading, etc.) */
export const emailFooterStatusAtom = atom<string | null>(null);

/** Per-mailbox IDLE status */
export const idleStatusAtom = atom<
  Record<string, "inactive" | "watching" | "polling" | string>
>({});

// ── Layout Persistence ──────────────────────────────────────────────

const EMAILLIST_WIDTH_KEY = "rp:emailListWidth";

/** A stored number pref, read when first used: this module is loaded before the
 *  page's preferences are (mount.tsx `loadPreferences`). */
function readNumberPref(key: string, min: number, fallback: number): number {
  const n = Number(uiStore.get("app_prefs", key));
  return Number.isFinite(n) && n >= min ? n : fallback;
}

const _emailListWidthBase = atom<number | null>(null);
export const emailListWidthAtom = atom(
  (get) => get(_emailListWidthBase) ?? readNumberPref(EMAILLIST_WIDTH_KEY, 260, 340),
  (_get, set, value: number) => {
    uiStore.set("app_prefs", EMAILLIST_WIDTH_KEY, String(value));
    set(_emailListWidthBase, value);
  }
);

/** How the mailbox is shown: the reading list, or the table. */
export type EmailLayout = "list" | "table";

const LAYOUT_KEY = "rp:emailLayout";
const _emailLayoutBase = atom<EmailLayout | null>(null);
export const emailLayoutAtom = atom(
  (get): EmailLayout => get(_emailLayoutBase) ?? (uiStore.get("app_prefs", LAYOUT_KEY) === "table" ? "table" : "list"),
  (_get, set, value: EmailLayout) => {
    uiStore.set("app_prefs", LAYOUT_KEY, value);
    set(_emailLayoutBase, value);
  }
);

/** Width of the message pane beside the table. */
const TABLE_PANE_WIDTH_KEY = "rp:emailTablePaneWidth";
const _tablePaneWidthBase = atom<number | null>(null);
export const emailTablePaneWidthAtom = atom(
  (get) => get(_tablePaneWidthBase) ?? readNumberPref(TABLE_PANE_WIDTH_KEY, 380, 520),
  (_get, set, value: number) => {
    uiStore.set("app_prefs", TABLE_PANE_WIDTH_KEY, String(value));
    set(_tablePaneWidthBase, value);
  }
);

// ── Messages Sub-View ─────────────────────────────────────────────

export type MessagesSubView = "accounts" | "inboxes";

const SUB_VIEW_KEY = "rp:messages-subView";
const _subViewBase = atom<MessagesSubView>(
  (() => {
    const v = uiStore.get("app_prefs", SUB_VIEW_KEY);
    return v === "inboxes" ? "inboxes" : "accounts";
  })()
);
export const messagesSubViewAtom = atom(
  (get) => get(_subViewBase),
  (_get, set, value: MessagesSubView) => {
    uiStore.set("app_prefs", SUB_VIEW_KEY, value);
    set(_subViewBase, value);
  }
);

// ── Project Email ────────────────────────────────────────────────

export interface ProjectEmailFilters {
  keywords?: string[];
  senders?: string[];
  recipients?: string[];
  dateFrom?: string | null;
  dateTo?: string | null;
  hasAttachment?: boolean;
}

export interface ProjectEmailConfig {
  mailboxIds: number[];
  filters: ProjectEmailFilters;
}

/** Currently active project email resource ID (persisted) */
const ACTIVE_PE_KEY = "rp:email:activeProjectEmail";
const _activeProjectEmailIdBase = atom<string | null>(
  uiStore.get("app_prefs", ACTIVE_PE_KEY) || null
);
export const activeProjectEmailIdAtom = atom(
  (get) => get(_activeProjectEmailIdBase),
  (_get, set, value: string | null) => {
    if (value) {
      uiStore.set("app_prefs", ACTIVE_PE_KEY, value);
    } else {
      uiStore.remove("app_prefs", ACTIVE_PE_KEY);
    }
    set(_activeProjectEmailIdBase, value);
  }
);

/** Whether the project email editor is open (create or edit mode) */
export const projectEmailEditingAtom = atom<boolean>(false);

/** A transient create request, distinct from the persisted Resource selection.
 * Each user request gets a new object so late completions can be fenced. */
export interface ProjectEmailCreateRequest {
  projectId: string | null;
}
export const projectEmailCreateRequestAtom = atom<ProjectEmailCreateRequest | null>(null);

/** Bump to trigger sidebar project email list refresh */
export const projectEmailRefreshAtom = atom(0);

/** Shared thread list for project email views — written by search, read by list, updated by viewer */
export const projectEmailThreadsAtom = atom<import("./emailStore").Thread[]>([]);
