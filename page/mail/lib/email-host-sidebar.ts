// The Email Applet's mailbox column as a host sidebar model
// (`ctx.sdk.workspaces.setSidebar`). Pure: it maps the page's existing state
// (accounts, mailboxes, selection, collapsed accounts) to the generic model,
// and parses the ids the host sends back.
import { accountContext, mailboxContext } from "./copyContext";
import type { SidebarBlock, SidebarItem, SidebarModel } from "@rightplace/applet-sdk/v2";
import type { Account, Mailbox } from "../stores/emailStore";
import { getMailboxDisplayName, getMailboxIconName } from "./mailboxIcons";

export const OVERVIEW_ID = "overview";
export const ERRORS_ID = "errors";
export const TREE_ID = "mail";

export interface BuildEmailSidebarModelInput {
  accounts: Account[];
  mailboxes: Record<number, Mailbox[]>;
  loading: Record<string, boolean>;
  /** Accounts whose mailbox list is folded. */
  collapsed: ReadonlySet<number>;
  selectedMailboxId: number | null;
  selectedAccountId: number | null;
  overviewActive: boolean;
  /** Accounts with a current error; shows the Errors item at the top. */
  errorCount: number;
  errorsActive: boolean;
  /** Addresses this Applet lists with no account on this device. */
  missingAddresses: string[];
  /** Addresses connected here that were taken out of this Applet on another computer. */
  removedElsewhere?: string[];
  refreshing: boolean;
  /** Mailboxes hidden from the list (virtual IMAP namespaces). */
  isHidden: (mailbox: Mailbox) => boolean;
}

export const accountItemId = (accountId: number) => `account:${accountId}`;
export const mailboxItemId = (accountId: number, mailboxId: number) => `mailbox:${accountId}:${mailboxId}`;
export const missingItemId = (address: string) => `missing:${address}`;

export type EmailSidebarTarget =
  | { kind: "overview" }
  | { kind: "errors" }
  | { kind: "account"; accountId: number }
  | { kind: "mailbox"; accountId: number; mailboxId: number }
  | { kind: "missing"; address: string }
  | null;

export function parseItemId(id: string): EmailSidebarTarget {
  if (id === OVERVIEW_ID) return { kind: "overview" };
  if (id === ERRORS_ID) return { kind: "errors" };
  if (id.startsWith("missing:")) return { kind: "missing", address: id.slice("missing:".length) };
  const parts = id.split(":");
  if (parts[0] === "account" && parts.length === 2) {
    const accountId = Number(parts[1]);
    return Number.isFinite(accountId) ? { kind: "account", accountId } : null;
  }
  if (parts[0] === "mailbox" && parts.length === 3) {
    const accountId = Number(parts[1]);
    const mailboxId = Number(parts[2]);
    return Number.isFinite(accountId) && Number.isFinite(mailboxId) ? { kind: "mailbox", accountId, mailboxId } : null;
  }
  return null;
}

/** The marks of an account row: taken out on another computer, sign-in expired. */
function accountBadges(account: Account, removedElsewhere: string[]): { badges?: SidebarItem["badges"] } {
  const badges: NonNullable<SidebarItem["badges"]> = [];
  if (removedElsewhere.some((address) => address.trim().toLowerCase() === account.email.trim().toLowerCase())) {
    // Short: a long mark pushes the account's name out of a narrow sidebar. The title says the rest.
    badges.push({ text: "Removed", tone: "amber", title: "Removed from this Applet on another computer. Choose Remove here or Keep above the mail." });
  }
  if (account.authStatus === "expired") {
    badges.push({ icon: "AlertTriangle", tone: "amber", title: "Sign-in expired" });
  }
  return badges.length > 0 ? { badges } : {};
}

export function buildEmailSidebarModel(input: BuildEmailSidebarModelInput): SidebarModel {
  const items: SidebarItem[] = [];
  if (input.errorCount > 0) {
    items.push({ id: ERRORS_ID, label: "Errors", icon: "AlertTriangle", iconTone: "amber", trailing: String(input.errorCount) });
  }
  items.push({ id: OVERVIEW_ID, label: "Overview", icon: "BarChart3" });
  const loadingIds: string[] = [];
  for (const account of input.accounts) {
    const id = accountItemId(account.id);
    const list = input.mailboxes[account.id];
    const item: SidebarItem = {
      id,
      label: account.displayName || account.email,
      kind: "group",
      icon: "Mail",
      ...accountBadges(account, input.removedElsewhere ?? []),
      // The same request as the row's Copy context: the row can be dragged onto a chat
      // (sidebarFeatures "itemContext"; older hosts ignore it).
      context: accountContext(account),
    };
    if (list) {
      item.children = list.filter((mb) => !input.isHidden(mb)).map((mb): SidebarItem => ({
        id: mailboxItemId(account.id, mb.id),
        label: getMailboxDisplayName(mb.name, mb.path),
        icon: getMailboxIconName(mb.role, mb.name),
        ...(mb.unseenCount > 0 ? { trailing: String(mb.unseenCount) } : {}),
        context: mailboxContext(account, mb, getMailboxDisplayName(mb.name, mb.path)),
      }));
    } else if (input.loading[`mailboxes_${account.id}`]) {
      loadingIds.push(id);
    }
    items.push(item);
  }
  for (const address of input.missingAddresses) {
    items.push({
      id: missingItemId(address),
      label: address,
      icon: "Mail",
      muted: true,
      badges: [{ text: "Not connected", tone: "muted", title: "Not connected on this device. Click to connect." }],
    });
  }

  const selected = input.errorsActive
    ? [ERRORS_ID]
    : input.overviewActive
    ? [OVERVIEW_ID]
    : input.selectedMailboxId != null && input.selectedAccountId != null
      ? [mailboxItemId(input.selectedAccountId, input.selectedMailboxId)]
      : [];

  const body: SidebarBlock[] = [{
    type: "tree",
    id: TREE_ID,
    items,
    selected,
    expanded: input.accounts.filter((a) => !input.collapsed.has(a.id)).map((a) => accountItemId(a.id)),
    loading: loadingIds,
    multiSelect: false,
    draggable: false,
    flyout: false,
    // Rows move among their siblings (accounts; one account's mailboxes) on hosts
    // that offer tree reorder; older hosts drop the field.
    ...({ reorderable: true } as object),
  } as SidebarBlock];

  return {
    title: "Mailboxes",
    icon: "Mail",
    toolbar: {
      items: [
        { type: "button", id: "addAccount", icon: "Plus", label: "Add email account" },
        { type: "button", id: "refresh", icon: "RefreshCw", label: "Refresh", disabled: input.refreshing },
      ],
    },
    body,
  };
}
