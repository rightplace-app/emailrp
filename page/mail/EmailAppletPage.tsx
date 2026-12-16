// Email Applet page for the Applet's accounts (owner, 2026-12-16: several
// accounts per Email Applet; the mailbox column moves to the app sidebar).
// Copied from Core UI `src/pages/MessagesPage.tsx` (2026-12-11) and edited:
// no global /messages route, no RightPlace sign-in gate, no account list;
// Settings and Agent are the host's Resource tabs; compose opens in the page.

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useAtom, useAtomValue } from "jotai";
import { useResize, ResizeHandle } from "@rightplace/ui";
import { Pencil, AlertTriangle, Loader2, ArrowLeft } from "lucide-react";
import { useEmailStore } from "./stores/emailStore";

import {
  selectedAccountIdAtom,
  selectedThreadIdAtom,
  boundAccountIdsAtom,
  emailOverviewActiveAtom,
  emailErrorsActiveAtom,
  emailListWidthAtom,
} from "./stores/emailAtoms";
import EmailMessageList from "./EmailMessageList";
import EmailMessageViewer from "./EmailMessageViewer";
// Loaded when Overview opens: its charts (recharts) need not load with the page.
const EmailOverviewPanel = lazy(() => import("./EmailOverviewPanel"));
import ShortcutHelpModal from "./components/ShortcutHelpModal";
import { EmailShortcuts } from "./hooks/useEmailShortcuts";
import { useEmailSyncActivity } from "./hooks/useEmailSyncActivity";
import { EmailShortcutScope } from "./components/EmailShortcutScope";
import { useGoogleOAuthConnect } from "../settings/useGoogleOAuthConnect";
import ComposePane from "./ComposePane";
import MailboxSidebar, { MAILBOX_COLUMN_WIDTH } from "./MailboxSidebar";
import { useOpenCompose } from "./hooks/useOpenCompose";
import { useMailPatches } from "./hooks/useMailPatches";
import { useEmailSyncState, useAccountErrors } from "./hooks/useEmailSyncFooter";
import EmailErrorsPanel from "./EmailErrorsPanel";

/** Space the message body needs beside the list before the page goes narrow. */
const NARROW_READING_MIN = 380;

export default function MessagesPage() {
  const openCompose = useOpenCompose();
  useMailPatches();
  const loadAccounts = useEmailStore((s) => s.loadAccounts);
  const selectedAccountId = useAtomValue(selectedAccountIdAtom);
  const overviewActive = useAtomValue(emailOverviewActiveAtom);
  const [showHelp, setShowHelp] = useState(false);
  // The mailbox column is in the app's left sidebar while the host shows it.
  const [hostSidebar, setHostSidebar] = useState(false);
  const mailboxColumnWidth = hostSidebar ? 0 : MAILBOX_COLUMN_WIDTH;

  useEmailSyncActivity(true);
  const boundIds = useAtomValue(boundAccountIdsAtom);
  const allAccounts = useEmailStore((s) => s.accounts);
  const footerAccounts = useMemo(
    () => boundIds.map((id) => allAccounts.find((a) => a.id === id)).filter((a): a is NonNullable<typeof a> => !!a),
    [boundIds, allAccounts],
  );
  useEmailSyncState(footerAccounts);
  const accountErrors = useAccountErrors(footerAccounts);
  const errorsActive = useAtomValue(emailErrorsActiveAtom);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    loadAccounts().catch(() => {});
  }, []);

  const [emailListWidth, setEmailListWidth] = useAtom(emailListWidthAtom);
  const { size: listWidth, handleProps: listHandleProps } = useResize({
    defaultSize: emailListWidth,
    min: 260,
    max: 500,
    edge: "right",
    onResizeEnd: setEmailListWidth,
  });

  // Narrow page (owner, 2026-12-16, like RSS): one panel at a time. The list
  // fills the page; opening a message shows its body with Back above it.
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [readingOpen, setReadingOpen] = useState(false);
  const selectedThreadId = useAtomValue(selectedThreadIdAtom);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const check = () => {
      const width = el.offsetWidth;
      // A hidden tab has no layout; keep its mode until it is shown again.
      if (width > 0) setNarrow(width < mailboxColumnWidth + listWidth + NARROW_READING_MIN);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [mailboxColumnWidth, listWidth]);
  // A message picked in the list opens it; a cleared selection returns to the list.
  const lastThreadRef = useRef(selectedThreadId);
  useEffect(() => {
    if (selectedThreadId === lastThreadRef.current) return;
    lastThreadRef.current = selectedThreadId;
    setReadingOpen(selectedThreadId != null);
  }, [selectedThreadId]);

  async function handleCompose() {
    if (!selectedAccountId) return;
    await openCompose({
      accountId: selectedAccountId,
      mode: "new",
      replyToId: null,
    });
  }

  const globalHandlers = {
    compose: () => { handleCompose(); },
    focusSearch: () => {
      const el =
        searchInputRef.current ||
        document.querySelector<HTMLInputElement>(
          ".comp-email-message-list__search-input",
        );
      el?.focus();
    },
    showHelp: () => setShowHelp(true),
  };
  return (
    <EmailShortcutScope
      autoFocusWhen={true}
      className="page-messages relative flex flex-col h-full min-h-0 overflow-hidden bg-background"
    >
      <EmailShortcuts context="global" handlers={globalHandlers} enabled={true} />
      <EmailAuthExpiryRibbon />
      <div ref={bodyRef} className="page-messages__body relative flex flex-1 min-w-0 min-h-0">
      <MailboxSidebar onHostSidebar={setHostSidebar} />
      {errorsActive ? (
        <EmailErrorsPanel accounts={footerAccounts} errors={accountErrors} />
      ) : overviewActive ? (
        <Suspense fallback={<div className="page-messages__overview-loading flex-1" />}>
          <EmailOverviewPanel />
        </Suspense>
      ) : narrow ? (
        <>
          {readingOpen && selectedThreadId != null ? (
            <div className="page-messages__narrow-reading flex flex-col flex-1 min-w-0">
              <div
                className="page-messages__narrow-reading-header flex items-center px-2 shrink-0 border-b-[0.5px] border-border"
                style={{ height: "var(--toolbar-height)" }}
              >
                <button
                  type="button"
                  onClick={() => setReadingOpen(false)}
                  className="page-messages__narrow-back flex h-6 items-center gap-1 rounded pl-1.5 pr-2 opacity-80 hover:opacity-100 hover:bg-foreground/[0.06]"
                  title="Back to list"
                >
                  <ArrowLeft size={14} />
                  <span>Back</span>
                </button>
              </div>
              <div className="page-messages__narrow-viewer flex-1 min-h-0 min-w-0">
                <EmailMessageViewer />
              </div>
            </div>
          ) : (
            <>
              <div
                className="page-messages__narrow-list flex-1 min-w-0"
                onClick={(e) => {
                  // A click on a message row opens it, also the one already selected.
                  const row = (e.target as HTMLElement).closest("[data-rp-type='email.thread'], [data-rp-type='email.message']");
                  if (row && !(e.metaKey || e.ctrlKey || e.shiftKey)) requestAnimationFrame(() => setReadingOpen(true));
                }}
              >
                <EmailMessageList />
              </div>
              <button
                onClick={handleCompose}
                className="page-messages__compose absolute bottom-5 right-5 z-40 flex items-center justify-center w-10 h-10 rounded-full bg-primary text-primary-foreground shadow-lg hover:opacity-90"
                title="Compose"
              >
                <Pencil size={16} />
              </button>
            </>
          )}
        </>
      ) : (
        <>
          {/* Left: Message list */}
          <div
            className="shrink-0 border-r-[0.5px] border-border"
            style={{ width: listWidth }}
          >
            <EmailMessageList />
          </div>
          <ResizeHandle
            edge="right"
            {...listHandleProps}
            className="absolute top-0 z-50 h-full w-[12px] cursor-col-resize outline-none"
            style={{ left: mailboxColumnWidth + listWidth - 6 }}
          />

          {/* Right: Message viewer */}
          <div className="flex-1 min-w-0">
            <EmailMessageViewer />
          </div>

          {/* Compose button */}
          <button
            onClick={handleCompose}
            className="page-messages__compose absolute bottom-5 right-5 z-40 flex items-center justify-center w-10 h-10 rounded-full bg-primary text-primary-foreground shadow-lg hover:opacity-90"
            title="Compose"
          >
            <Pencil size={16} />
          </button>
        </>
      )}

      <ComposePane />

      <ShortcutHelpModal open={showHelp} onClose={() => setShowHelp(false)} />
      </div>
    </EmailShortcutScope>
  );
}

/**
 * Page-level warning ribbon shown at the top of `page-messages` whenever one
 * or more email accounts have an expired sign-in (`authStatus === "expired"`).
 * Auth-expiry is only ever flagged for Google/OAuth accounts, so reconnecting
 * always goes through `email_google_oauth_connect` (mirrors EditAccountModal's
 * handleReauth). Renders nothing when no account is expired.
 */
function EmailAuthExpiryRibbon() {
  const allAccounts = useEmailStore((s) => s.accounts);
  const boundIds = useAtomValue(boundAccountIdsAtom);
  const accounts = allAccounts.filter((a) => boundIds.includes(a.id));
  const loadAccounts = useEmailStore((s) => s.loadAccounts);
  const { loading: reauthing, error, connect: googleConnect, cancel: cancelReauth } = useGoogleOAuthConnect();

  const expired = accounts.filter((a) => a.authStatus === "expired");
  if (expired.length === 0) return null;

  const target = expired[0];
  const label =
    expired.length === 1
      ? `${target.email} sign-in expired. Reconnect to resume syncing.`
      : `${expired.length} accounts need to be reconnected, starting with ${target.email}.`;

  async function handleReconnect() {
    const result = await googleConnect({ accountId: target.id });
    if (result === null) return; // cancelled / timed out / failed (error is set on failure)
    await loadAccounts();
  }

  return (
    <div className="page-messages__auth-ribbon shrink-0 flex items-center gap-2 px-4 py-2 bg-amber-500/10 border-b border-amber-500/25">
      <AlertTriangle size={15} className="page-messages__auth-ribbon-icon shrink-0 text-amber-500" />
      <span className="page-messages__auth-ribbon-label flex-1 min-w-0 opacity-90">
        {error ? <span className="text-red-400">{error}</span> : label}
      </span>
      <button
        type="button"
        disabled={reauthing}
        onClick={handleReconnect}
        className="page-messages__auth-ribbon-btn shrink-0 flex items-center gap-1.5 px-3 py-1 rounded-md bg-foreground text-background font-medium hover:opacity-90 disabled:opacity-40"
      >
        {reauthing && <Loader2 size={13} className="animate-spin" />}
        {reauthing ? "Opening Google sign-in…" : "Reconnect"}
      </button>
      {reauthing && (
        <button
          type="button"
          onClick={cancelReauth}
          className="page-messages__auth-ribbon-cancel shrink-0 px-3 py-1 rounded-md text-foreground/70 hover:text-foreground hover:bg-foreground/10"
        >
          Cancel
        </button>
      )}
    </div>
  );
}
