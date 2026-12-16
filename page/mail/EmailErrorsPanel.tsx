// Errors view of the Email Applet (owner, 2026-12-16): the current error of
// each account, opened from the Errors item at the top of the sidebar. Each
// error is an accordion row: the header names the account and what failed;
// opened, it shows the plain sentence, the server's reply, the technical text
// formatted (lib/errorText.ts) and the two fixes: new sign-in details, or a retry.
import { useEffect, useRef, useState } from "react";
import { useAtomValue } from "jotai";
import { emailErrorsFocusAtom } from "./stores/emailAtoms";
import { AlertTriangle, CheckCircle2, ChevronRight, Loader2, RefreshCw, Settings } from "lucide-react";
import { errorHeadline, formatDetail, serverReply } from "./lib/errorText";
import { useEmailStore, type Account } from "./stores/emailStore";
import { EditAccountModal } from "../settings/EditAccountModal";
import type { AccountError } from "./hooks/useEmailSyncFooter";

export default function EmailErrorsPanel({ accounts, errors }: { accounts: Account[]; errors: AccountError[] }) {
  const [settingsAccount, setSettingsAccount] = useState<Account | null>(null);
  const [retrying, setRetrying] = useState<number | null>(null);
  // Open rows by account id; the first error starts open.
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set(errors.slice(0, 1).map((e) => e.accountId)));
  // A footer click names one account: open its row and bring it into view.
  const focus = useAtomValue(emailErrorsFocusAtom);
  const rowRefs = useRef(new Map<number, HTMLDivElement>());
  useEffect(() => {
    if (!focus) return;
    setOpen((prev) => new Set([...prev, focus.accountId]));
    requestAnimationFrame(() => rowRefs.current.get(focus.accountId)?.scrollIntoView({ block: "nearest" }));
  }, [focus]);
  const toggle = (id: number) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  async function retry(accountId: number) {
    setRetrying(accountId);
    const { syncMailboxList, startSync, loadMailboxes } = useEmailStore.getState();
    try {
      await syncMailboxList(accountId);
      await startSync(accountId);
      await loadMailboxes(accountId);
    } catch {
      /* the error stays listed with its new text */
    } finally {
      setRetrying(null);
    }
  }

  return (
    <div className="comp-email-errors flex-1 min-w-0 h-full overflow-y-auto">
      <div className="comp-email-errors__inner max-w-[720px] mx-auto px-6 py-6 flex flex-col gap-4">
        <h2 className="comp-email-errors__title text-lg font-semibold">Errors</h2>
        {errors.length === 0 ? (
          <div className="comp-email-errors__empty flex items-center gap-2 opacity-70">
            <CheckCircle2 size={16} className="text-green-500" />
            <span>No errors. Every account is syncing.</span>
          </div>
        ) : (
          errors.map((error) => {
            const account = accounts.find((a) => a.id === error.accountId);
            const isOpen = open.has(error.accountId);
            const reply = serverReply(error.detail);
            const headline = errorHeadline(error.detail);
            return (
              <div
                key={error.accountId}
                ref={(el) => {
                  if (el) rowRefs.current.set(error.accountId, el);
                  else rowRefs.current.delete(error.accountId);
                }}
                className="comp-email-errors__item rounded-lg border border-border/60"
                data-rp-id={String(error.accountId)}
                data-rp-type="email.accountError"
                data-rp-label={`${error.email}: ${error.message}`}
              >
                <button
                  type="button"
                  onClick={() => toggle(error.accountId)}
                  aria-expanded={isOpen}
                  className="comp-email-errors__head flex items-center gap-2 w-full px-4 py-3 text-left hover:bg-foreground/[0.03]"
                >
                  <ChevronRight size={14} className={`comp-email-errors__chevron shrink-0 opacity-70 ${isOpen ? "rotate-90" : ""}`} />
                  <AlertTriangle size={15} className="comp-email-errors__icon shrink-0 text-amber-500" />
                  <span className="comp-email-errors__account font-medium truncate">{error.email}</span>
                  <span className="comp-email-errors__summary flex-1 min-w-0 truncate opacity-70">{error.message}</span>
                  <span className="comp-email-errors__kind shrink-0 opacity-70">
                    {error.kind === "signIn" ? "Sign-in" : "Mail sync"}
                  </span>
                </button>
                {isOpen && (
                  <div className="comp-email-errors__body flex flex-col gap-3 px-4 pb-4 pt-1 border-t border-border/40">
                    <p className="comp-email-errors__message pt-2">{error.message}</p>
                    {error.kind === "sync" && (
                      <dl className="comp-email-errors__facts grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                        <dt className="comp-email-errors__fact-label opacity-70">What failed</dt>
                        <dd className="comp-email-errors__fact-value">{headline}</dd>
                        {reply && (
                          <>
                            <dt className="comp-email-errors__fact-label opacity-70">Server reply</dt>
                            <dd className="comp-email-errors__fact-value break-words">{reply}</dd>
                          </>
                        )}
                      </dl>
                    )}
                    <details className="comp-email-errors__technical rounded-md bg-foreground/[0.03] border border-border/40">
                      <summary className="comp-email-errors__technical-summary cursor-pointer px-3 py-1.5 opacity-80">Technical details</summary>
                      <div className="comp-email-errors__technical-text whitespace-pre-wrap break-words px-3 pb-3 opacity-80">
                        {formatDetail(error.detail)}
                      </div>
                    </details>
                    <div className="comp-email-errors__actions flex items-center gap-2">
                      {account && (
                        <button
                          type="button"
                          onClick={() => setSettingsAccount(account)}
                          className="comp-email-errors__settings flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border/60 hover:bg-foreground/5"
                        >
                          <Settings size={13} /> Account settings
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={retrying === error.accountId}
                        onClick={() => void retry(error.accountId)}
                        className="comp-email-errors__retry flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border/60 hover:bg-foreground/5 disabled:opacity-70"
                      >
                        {retrying === error.accountId ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                        Try again
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      {settingsAccount && (
        <EditAccountModal open={!!settingsAccount} onClose={() => setSettingsAccount(null)} account={settingsAccount} />
      )}
    </div>
  );
}
