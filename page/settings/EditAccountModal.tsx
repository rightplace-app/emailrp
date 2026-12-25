import { useEffect, useState } from "react";
import { Loader2, PlugZap, CheckCircle2, XCircle, ExternalLink, Info } from "lucide-react";
import {
  Modal,
  SegmentedToggle,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@rightplace/ui";
import { useEmailStore, type Account } from "../mail/stores/emailStore";
import { emailCtx, invoke } from "../mail/lib/host";
import { connectErrorMessage } from "../mail/lib/connectErrors";
import { useEmailAppletActions } from "../mail/lib/appletActions";
import type { Method } from "../mail/ConnectEmailAccount";
import { methodOf } from "../mail/lib/connectMethod";

const GMAIL = { imapHost: "imap.gmail.com", imapPort: 993, smtpHost: "smtp.gmail.com", smtpPort: 465 };

const METHOD_LABELS: Record<Method, string> = {
  gmail: "Gmail app password",
  "google-client": "Google client ID",
  custom: "Custom IMAP",
};

/** How an account signs in today, as one of the Add email methods. */
export function accountMethod(account: Account): Method {
  return methodOf(account.provider, account.authMethod);
}

const GOOGLE_APP_PASSWORDS_URL = "https://myaccount.google.com/apppasswords";
const GMAIL_APP_PASSWORD_HELP =
  "Gmail does not accept your Google password here. Turn on 2-Step Verification in your Google Account, " +
  "then create an app password and paste its 16 characters.";

/** Core reads "ssl" as TLS (email/types.rs); the selects name it "tls". */
const securityValue = (value: string) => (value === "ssl" ? "tls" : value);
import { useGoogleOAuthConnect } from "./useGoogleOAuthConnect";

interface ConnProfileInfo {
  protocol: string;
  host: string;
  port: number;
  security: string;
  username: string;
}

export function EditAccountModal({
  open,
  onClose,
  account,
}: {
  open: boolean;
  onClose: () => void;
  account: Account;
}) {
  const loadAccounts = useEmailStore((s) => s.loadAccounts);
  const [displayName, setDisplayName] = useState(account.displayName || "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const isPasswordAuth = account.authMethod === "password";
  // Owner, 2026-12-16: the form follows the connection method; another method
  // connects the account again (EmailAppletRoot.switchMethod).
  const currentMethod = accountMethod(account);
  const [method, setMethod] = useState<Method>(currentMethod);
  const actions = useEmailAppletActions();
  const switching = method !== currentMethod;
  const [connDirty, setConnDirty] = useState(false);

  // Re-auth (OAuth accounts)
  const { loading: reauthing, error: reauthError, setError: setReauthError, connect: googleConnect, cancel: cancelReauth } = useGoogleOAuthConnect();

  // Connection fields (only for Custom IMAP)
  const [imapHost, setImapHost] = useState("");
  const [imapPort, setImapPort] = useState(993);
  const [imapSecurity, setImapSecurity] = useState("tls");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState(465);
  const [smtpSecurity, setSmtpSecurity] = useState("tls");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; steps: { step: string; ok: boolean; error?: string; count?: number; mailboxes?: string[] }[] } | null>(null);

  async function handleTestConnection() {
    if (!imapHost) return;
    setTesting(true);
    setTestResult(null);
    try {
      // For edit, if no new password entered, use existing account test
      if (!password) {
        const result = await invoke<typeof testResult>("email_test_connection", { accountId: account.id });
        setTestResult(result);
      } else {
        const gmail = currentMethod === "gmail";
        const result = await invoke<typeof testResult>("email_test_connection_raw", {
          imapHost: gmail ? GMAIL.imapHost : imapHost,
          imapPort: gmail ? GMAIL.imapPort : imapPort,
          imapSecurity: gmail ? "tls" : imapSecurity,
          username: gmail ? account.email : username || account.email,
          password: gmail ? password.replace(/\s+/g, "") : password,
        });
        setTestResult(result);
      }
    } catch (err: any) {
      setTestResult({ ok: false, steps: [{ step: "invoke", ok: false, error: err?.toString() }] });
    } finally {
      setTesting(false);
    }
  }

  async function handleReauth() {
    const result = await googleConnect({ accountId: account.id });
    if (result === null) return; // cancelled / timed out / failed (reauthError is set on failure)
    await loadAccounts();
    onClose();
  }

  useEffect(() => {
    if (open) {
      setDisplayName(account.displayName || "");
      setMethod(accountMethod(account));
      setConnDirty(false);
      setError("");
      setPassword("");
      setTestResult(null);
      setReauthError("");

      if (isPasswordAuth) {
        setLoadingProfiles(true);
        invoke<ConnProfileInfo[]>("email_get_conn_profiles", { accountId: account.id })
          .then((profiles) => {
            const imap = profiles.find((p) => p.protocol === "imap");
            const smtp = profiles.find((p) => p.protocol === "smtp");
            if (imap) {
              setImapHost(imap.host);
              setImapPort(imap.port);
              setImapSecurity(securityValue(imap.security));
              setUsername(imap.username);
            }
            if (smtp) {
              setSmtpHost(smtp.host);
              setSmtpPort(smtp.port);
              setSmtpSecurity(securityValue(smtp.security));
            }
          })
          .catch(() => {})
          .finally(() => setLoadingProfiles(false));
      }
    }
  }, [open, account, isPasswordAuth]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const input: Record<string, unknown> = {
        displayName: displayName.trim() || null,
      };
      if (currentMethod === "gmail" && password) {
        // Google shows the app password in groups of four; the spaces are not part of it.
        input.password = password.replace(/\s+/g, "");
      } else if (currentMethod === "custom") {
        input.imapHost = imapHost;
        input.imapPort = imapPort;
        input.imapSecurity = imapSecurity;
        input.smtpHost = smtpHost;
        input.smtpPort = smtpPort;
        input.smtpSecurity = smtpSecurity;
        input.username = username;
        if (password) input.password = password;
      }
      await invoke("email_update_account", { accountId: account.id, input });
      await loadAccounts();
      // The person changed this account here: its row in the Applet's shared list follows.
      void actions?.accountEdited(account.id);
      onClose();
      // New sign-in details: fetch the mailbox list again and resume syncing
      // (a failure shows in the footer).
      if (isPasswordAuth && (password || connDirty)) {
        const { syncMailboxList, startSync } = useEmailStore.getState();
        void syncMailboxList(account.id).then(() => startSync(account.id)).catch(() => {});
      }
    } catch (err: any) {
      setError(err?.toString() || "Failed to update account");
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass = "comp-edit-account-modal__input w-full px-3 py-2 rounded-md bg-foreground/[0.04] border border-border/50 outline-none focus:border-primary/50 placeholder:opacity-70";

  return (
    <Modal open={open} onClose={onClose} maxWidth={640}>
      <form className="comp-edit-account-modal__form" onSubmit={handleSubmit}>
        <Modal.Header>Edit account</Modal.Header>
        <Modal.Body>
          <div className="comp-edit-account-modal__field">
            <label className="comp-edit-account-modal__label font-medium block mb-1">
              Email
            </label>
            <div className="comp-edit-account-modal__static comp-edit-account-modal__static--email px-3 py-2 rounded-md bg-foreground/[0.04] border border-border/50 opacity-70">
              {account.email}
            </div>
          </div>

          <div className="comp-edit-account-modal__field">
            <label className="comp-edit-account-modal__label font-medium block mb-1">
              Display name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className={inputClass}
              autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
            />
          </div>

          <div className="comp-edit-account-modal__field comp-edit-account-modal__field--method">
            <label className="comp-edit-account-modal__label font-medium block mb-1">
              Connection
            </label>
            <SegmentedToggle<Method>
              className="comp-edit-account-modal__methods"
              full
              value={method}
              onChange={(next) => { setMethod(next); setError(""); setTestResult(null); }}
              options={(Object.keys(METHOD_LABELS) as Method[]).map((m) => ({ value: m, label: METHOD_LABELS[m] }))}
            />
          </div>

          {switching && (
            <div className="comp-edit-account-modal__switch rounded-md border border-border/60 bg-foreground/[0.03] px-3 py-3 flex flex-col gap-2">
              <p className="comp-edit-account-modal__switch-text">
                This account signs in with {METHOD_LABELS[currentMethod]}. To use {METHOD_LABELS[method]}, connect it again:
                you sign in, and its mail is downloaded to this device again. Nothing changes on the server.
              </p>
              <button
                type="button"
                disabled={!actions}
                onClick={() => {
                  if (!actions) return;
                  onClose();
                  void actions.switchMethod(account, method);
                }}
                className="comp-edit-account-modal__switch-btn self-start px-3 py-1.5 rounded-md bg-primary text-primary-foreground font-medium hover:opacity-90 disabled:opacity-70"
              >
                Connect with {METHOD_LABELS[method]}
              </button>
            </div>
          )}

          {!switching && currentMethod === "google-client" && (
            <div className="comp-edit-account-modal__reauth">
              {account.authStatus === "expired" && (
                <p className="comp-edit-account-modal__reauth-warning opacity-70 mb-2">
                  Sign-in expired. Sign in again to resume syncing this account.
                </p>
              )}
              <button
                type="button"
                disabled={reauthing}
                onClick={handleReauth}
                className={`comp-edit-account-modal__reauth-btn w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-md disabled:opacity-70 ${
                  account.authStatus === "expired"
                    ? "bg-foreground text-background"
                    : "bg-foreground/[0.06] hover:bg-foreground/10"
                }`}
              >
                {reauthing && <Loader2 size={13} className="animate-spin" />}
                {reauthing ? "Opening Google sign-in…" : "Sign in with Google again"}
              </button>
              {reauthing && (
                <button
                  type="button"
                  onClick={cancelReauth}
                  className="comp-edit-account-modal__reauth-cancel w-full mt-1.5 px-3 py-1.5 rounded-md text-foreground/70 hover:text-foreground hover:bg-foreground/5"
                >
                  Cancel
                </button>
              )}
              {reauthError && (
                <p className="comp-edit-account-modal__reauth-error opacity-70 mt-2 text-red-400">
                  {reauthError}
                </p>
              )}
            </div>
          )}

          {!switching && isPasswordAuth && !loadingProfiles && (
            <>
              {currentMethod === "custom" && (
              <>
              <div className="comp-edit-account-modal__conn-section grid grid-cols-[1fr_auto_auto] gap-2">
                <div className="comp-edit-account-modal__field">
                  <label className="comp-edit-account-modal__label font-medium block mb-1">IMAP host</label>
                  <input type="text" value={imapHost} onChange={(e) => { setImapHost(e.target.value); setConnDirty(true); }} className={inputClass} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
                </div>
                <div className="comp-edit-account-modal__field">
                  <label className="comp-edit-account-modal__label font-medium block mb-1">Port</label>
                  <input type="number" value={imapPort} onChange={(e) => { setImapPort(Number(e.target.value)); setConnDirty(true); }} className={inputClass + " w-20"} />
                </div>
                <div className="comp-edit-account-modal__field">
                  <label className="comp-edit-account-modal__label font-medium block mb-1">Security</label>
                  <Select value={imapSecurity} onValueChange={(v) => { setImapSecurity(v); setConnDirty(true); }}>
                    <SelectTrigger className="comp-edit-account-modal__security-select w-28 h-[38px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="tls">TLS</SelectItem>
                      <SelectItem value="starttls">StartTLS</SelectItem>
                      <SelectItem value="none">None</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="comp-edit-account-modal__conn-section grid grid-cols-[1fr_auto_auto] gap-2">
                <div className="comp-edit-account-modal__field">
                  <label className="comp-edit-account-modal__label font-medium block mb-1">SMTP host</label>
                  <input type="text" value={smtpHost} onChange={(e) => { setSmtpHost(e.target.value); setConnDirty(true); }} className={inputClass} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
                </div>
                <div className="comp-edit-account-modal__field">
                  <label className="comp-edit-account-modal__label font-medium block mb-1">Port</label>
                  <input type="number" value={smtpPort} onChange={(e) => { setSmtpPort(Number(e.target.value)); setConnDirty(true); }} className={inputClass + " w-20"} />
                </div>
                <div className="comp-edit-account-modal__field">
                  <label className="comp-edit-account-modal__label font-medium block mb-1">Security</label>
                  <Select value={smtpSecurity} onValueChange={(v) => { setSmtpSecurity(v); setConnDirty(true); }}>
                    <SelectTrigger className="comp-edit-account-modal__security-select w-28 h-[38px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="tls">TLS</SelectItem>
                      <SelectItem value="starttls">StartTLS</SelectItem>
                      <SelectItem value="none">None</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="comp-edit-account-modal__conn-section grid grid-cols-2 gap-2">
                <div className="comp-edit-account-modal__field">
                  <label className="comp-edit-account-modal__label font-medium block mb-1">Username</label>
                  <input type="text" value={username} onChange={(e) => { setUsername(e.target.value); setConnDirty(true); }} placeholder={account.email} className={inputClass} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
                </div>
                <div className="comp-edit-account-modal__field">
                  <label className="comp-edit-account-modal__label font-medium block mb-1">Password</label>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="(unchanged)" className={inputClass} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
                </div>
              </div>
              </>
              )}
              {currentMethod === "gmail" && (
                <div className="comp-edit-account-modal__field comp-edit-account-modal__field--app-password">
                  <label className="comp-edit-account-modal__label font-medium block mb-1">App password</label>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Unchanged. Paste a new app password to replace it." className={inputClass} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
                </div>
              )}
              {currentMethod === "gmail" && (
                <p className="comp-edit-account-modal__app-password-hint flex items-center gap-1.5 opacity-70">
                  <button
                    type="button"
                    onClick={() => { void emailCtx().sdk.openExternal?.(GOOGLE_APP_PASSWORDS_URL); }}
                    className="comp-edit-account-modal__app-password-link inline-flex items-center gap-1 underline"
                  >
                    Create an app password <ExternalLink size={12} />
                  </button>
                  <span title={GMAIL_APP_PASSWORD_HELP} aria-label={GMAIL_APP_PASSWORD_HELP} className="comp-edit-account-modal__app-password-info inline-flex">
                    <Info size={13} />
                  </span>
                </p>
              )}
              {/* Test Connection */}
              <div className="comp-edit-account-modal__test-section space-y-2">
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testing || (currentMethod === "custom" ? !imapHost : false)}
                  className="comp-edit-account-modal__test-btn flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border/50 hover:bg-foreground/5 font-medium disabled:opacity-70"
                >
                  {testing ? <Loader2 size={13} className="animate-spin" /> : <PlugZap size={13} />}
                  {testing ? "Testing…" : "Test connection"}
                </button>
                {testResult && (
                  <div className={`comp-edit-account-modal__test-result px-3 py-2 rounded-md border ${testResult.ok ? "bg-green-500/10 border-green-500/20" : "bg-red-500/10 border-red-500/20"}`}>
                    {testResult.steps.map((s, i) => (
                      <div key={i} className="comp-edit-account-modal__test-step flex items-center gap-1.5">
                        {s.ok ? <CheckCircle2 size={12} className="text-green-400 shrink-0" /> : <XCircle size={12} className="text-red-400 shrink-0" />}
                        <span className="comp-edit-account-modal__test-step-name opacity-70">{s.step}</span>
                        {s.error && <span className="comp-edit-account-modal__test-step-error text-red-400 break-words min-w-0" title={s.error}>— {connectErrorMessage(s.error)}</span>}
                        {s.step === "list_mailboxes" && s.ok && <span className="comp-edit-account-modal__test-step-count opacity-70">— {s.count} mailboxes</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {error && (
            <div className="comp-edit-account-modal__error px-3 py-2 rounded-md bg-red-500/10 border border-red-500/20 text-red-400">
              {error}
            </div>
          )}
        </Modal.Body>

        <Modal.Footer className="justify-end">
          <button
            type="button"
            onClick={onClose}
            className="comp-edit-account-modal__cancel px-3 py-1.5 rounded-md hover:bg-foreground/5"
          >
            Cancel
          </button>
          {!switching && <button
            type="submit"
            disabled={submitting || loadingProfiles || (isPasswordAuth && (!!password || connDirty) && !testResult?.ok)}
            className="comp-edit-account-modal__submit flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-primary text-primary-foreground font-medium hover:opacity-90 disabled:opacity-70"
          >
            {submitting && <Loader2 size={12} className="animate-spin" />}
            {submitting ? "Saving…" : "Save"}
          </button>}
        </Modal.Footer>
      </form>
    </Modal>
  );
}
