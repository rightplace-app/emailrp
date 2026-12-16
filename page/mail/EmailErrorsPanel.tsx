// Errors view of the Email Applet (owner, 2026-12-16): the current error of
// each account, opened from the Errors item at the top of the sidebar. Each
// row says what failed in a plain sentence, keeps the server's own text
// below it, and offers the two fixes: new sign-in details, or a retry.
import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Settings } from "lucide-react";
import { useEmailStore, type Account } from "./stores/emailStore";
import { EditAccountModal } from "../settings/EditAccountModal";
import type { AccountError } from "./hooks/useEmailSyncFooter";

export default function EmailErrorsPanel({ accounts, errors }: { accounts: Account[]; errors: AccountError[] }) {
  const [settingsAccount, setSettingsAccount] = useState<Account | null>(null);
  const [retrying, setRetrying] = useState<number | null>(null);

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
            return (
              <div
                key={error.accountId}
                className="comp-email-errors__item rounded-lg border border-border/60 px-4 py-3 flex flex-col gap-2"
                data-rp-id={String(error.accountId)}
                data-rp-type="email.accountError"
                data-rp-label={`${error.email}: ${error.message}`}
              >
                <div className="comp-email-errors__head flex items-center gap-2">
                  <AlertTriangle size={15} className="comp-email-errors__icon shrink-0 text-amber-500" />
                  <span className="comp-email-errors__account font-medium truncate">{error.email}</span>
                  <span className="comp-email-errors__kind opacity-70">
                    {error.kind === "signIn" ? "Sign-in" : "Mail sync"}
                  </span>
                </div>
                <p className="comp-email-errors__message">{error.message}</p>
                {error.detail !== error.message && (
                  <p className="comp-email-errors__detail opacity-70 break-words">{error.detail}</p>
                )}
                <div className="comp-email-errors__actions flex items-center gap-2 pt-1">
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
