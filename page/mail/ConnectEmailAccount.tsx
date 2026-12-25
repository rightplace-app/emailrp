// Connect form of an Email Applet. Used as the details step of the Add email
// modal (AddEmailModal.tsx), which picks the method in its first step and
// passes it as `method`. Copied from `../settings/AddEmailAccountModal.tsx`
// (2026-12-11) and edited.
//
// Owner, 2026-12-12: Gmail app password first and recommended, with Google's
// App passwords page and the steps at the top; the user's own Google client
// (client ID and secret) as an option; custom IMAP last. Owner, 2026-12-16:
// the method is chosen in its own step. The result goes to `onConnected`,
// which lists it in the Applet.
import { useState } from "react";
import { invoke, emailCtx } from "./lib/host";
import { Loader2, CheckCircle2, XCircle, PlugZap, Info, ExternalLink } from "lucide-react";
import { Input, SegmentedToggle, Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@rightplace/ui";
import { useEmailStore, type AddAccountInput, type Account } from "./stores/emailStore";
import { useGoogleOAuthConnect } from "../settings/useGoogleOAuthConnect";
import { connectErrorMessage } from "./lib/connectErrors";
import type { SyncedAccount } from "./lib/accountSync";
import { methodOf } from "./lib/connectMethod";

interface ConnectEmailAccountProps {
  /** Called with the connected account; the caller binds it to the Applet. */
  onConnected: (account: Account) => Promise<void>;
  /** The address this Applet is bound to, when it has no account on this device. */
  fixedAddress?: string | null;
  /** Throws when the address may not be connected here (bound to another Email Applet). */
  checkAddress?: (address: string) => Promise<void>;
  /** `add` / `modal`: inside a modal (no page title, no centering). */
  variant?: "page" | "add" | "modal";
  /** The connection method chosen in an earlier step; hides the method switch. */
  method?: Method;
  /** Shown under the email address (the Add view's name field). */
  afterEmail?: React.ReactNode;
  /** Told every change of the email address. */
  onEmailChange?: (email: string) => void;
  /** The address as another computer connected it: display name, servers and
   *  user name start filled and stay editable. It never carries a password,
   *  token or Google client; those are typed here. */
  prefill?: SyncedAccount | null;
}

/** Core reads "ssl" as TLS (email/types.rs); the selects name it "tls". */
const securityValue = (value: string | null | undefined, fallback: string) =>
  !value ? fallback : value === "ssl" ? "tls" : value;

export type Method = "gmail" | "google-client" | "custom";

/** Google's page where a user with 2-Step Verification creates an app password.
 *  It takes no parameter for the app name (checked 2026-12-12), so the steps say what to type. */
const GOOGLE_APP_PASSWORDS_URL = "https://myaccount.google.com/apppasswords";
const GOOGLE_CLIENT_GUIDE =
  "In Google Cloud console: create a project, enable the Gmail API, set up the OAuth consent screen " +
  "(user type Personal if offered; otherwise External with yourself as a test user, and Google then " +
  "asks you to sign in again every 7 days), then create an OAuth client of type Desktop app and copy " +
  "its client ID and secret here.";

const GMAIL = { imapHost: "imap.gmail.com", imapPort: 993, smtpHost: "smtp.gmail.com", smtpPort: 465 };

const inputClass =
  "comp-add-email-modal__input w-full px-3 py-2 rounded-md bg-foreground/[0.04] border border-border/50 outline-none focus:border-primary/50 placeholder:opacity-70";

function openExternal(url: string) {
  void emailCtx().sdk.openExternal?.(url);
}

export default function ConnectEmailAccount({
  onConnected,
  fixedAddress = null,
  checkAddress,
  variant = "page",
  afterEmail,
  onEmailChange,
  method: chosenMethod,
  prefill = null,
}: ConnectEmailAccountProps) {
  const addAccount = useEmailStore((s) => s.addAccount);
  const [method, setMethod] = useState<Method>(chosenMethod ?? "gmail");

  const [email, setEmail] = useState(fixedAddress ?? "");
  // Server settings fill only the method they were saved with.
  const servers = prefill && methodOf(prefill.provider, prefill.authMethod) === method ? prefill : null;
  const [displayName, setDisplayName] = useState(prefill?.displayName ?? "");
  const [password, setPassword] = useState("");
  const [imapHost, setImapHost] = useState(servers?.imapHost ?? "");
  const [imapPort, setImapPort] = useState(servers?.imapPort ?? 993);
  const [imapSecurity, setImapSecurity] = useState(securityValue(servers?.imapSecurity, "tls"));
  const [smtpHost, setSmtpHost] = useState(servers?.smtpHost ?? "");
  const [smtpPort, setSmtpPort] = useState(servers?.smtpPort ?? 465);
  const [smtpSecurity, setSmtpSecurity] = useState(securityValue(servers?.smtpSecurity, "tls"));
  // The user name the other computer signs in with, while the address is the one it was saved for.
  const signInName = () => {
    const typed = email.trim();
    return servers?.username && typed.toLowerCase() === servers.address.trim().toLowerCase() ? servers.username : typed;
  };
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; steps: { step: string; ok: boolean; error?: string; count?: number; mailboxes?: string[] }[] } | null>(null);
  const { loading: oauthLoading, error: oauthError, connect: googleConnect, cancel: cancelOAuth } = useGoogleOAuthConnect();

  function changeMethod(next: Method) {
    if (submitting || oauthLoading) return;
    setMethod(next);
    setError("");
    setTestResult(null);
  }

  async function handleTestConnection() {
    if (!imapHost || !password) return;
    setTesting(true);
    setTestResult(null);
    try {
      const result = await invoke<typeof testResult>("email_test_connection_raw", {
        imapHost,
        imapPort,
        imapSecurity,
        username: signInName() || "",
        password,
      });
      setTestResult(result);
    } catch (err: any) {
      setTestResult({ ok: false, steps: [{ step: "invoke", ok: false, error: err?.toString() }] });
    } finally {
      setTesting(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;
    setSubmitting(true);
    setError("");
    const gmail = method === "gmail";
    try {
      const input: AddAccountInput = {
        email: email.trim(),
        displayName: displayName.trim() || undefined,
        provider: gmail ? "gmail" : "custom",
        authMethod: "password",
        imapHost: gmail ? GMAIL.imapHost : imapHost,
        imapPort: gmail ? GMAIL.imapPort : imapPort,
        imapSecurity: gmail ? "tls" : imapSecurity,
        smtpHost: gmail ? GMAIL.smtpHost : smtpHost,
        smtpPort: gmail ? GMAIL.smtpPort : smtpPort,
        smtpSecurity: gmail ? "tls" : smtpSecurity,
        username: gmail ? email.trim() : signInName(),
        // Google shows the app password in groups of four; the spaces are not part of it.
        password: gmail ? password.replace(/\s+/g, "") : password,
      };
      await checkAddress?.(input.email);
      // Gmail: sign in once before saving, so a password Google refuses is never
      // kept (the custom form tests with its own Test connection button).
      if (gmail) {
        const test = await invoke<NonNullable<typeof testResult>>("email_test_connection_raw", {
          imapHost: GMAIL.imapHost,
          imapPort: GMAIL.imapPort,
          imapSecurity: "tls",
          username: input.username,
          password: input.password,
        });
        const failed = test?.steps?.find((step) => !step.ok);
        if (!test?.ok) throw new Error(failed?.error || "Gmail did not accept this sign-in.");
      }
      const account = await addAccount(input);
      await onConnected(account);
    } catch (err: any) {
      setError(connectErrorMessage(err) || "Failed to add account");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleClient(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const typed = email.trim();
    if (!typed) return;
    try {
      await checkAddress?.(typed);
    } catch (err: any) {
      setError(connectErrorMessage(err));
      return;
    }
    const account = (await googleConnect({
      accountId: null,
      ownClient: { clientId: clientId.trim(), clientSecret: clientSecret.trim() },
    })) as Account | null;
    if (!account) return; // cancelled, timed out or failed (oauthError is set on failure)
    if (account.email.trim().toLowerCase() !== typed.toLowerCase()) {
      // Remove the account just made, unless another Email Applet holds that address.
      const heldElsewhere = await Promise.resolve(checkAddress?.(account.email)).then(() => false, () => true);
      if (!heldElsewhere) await useEmailStore.getState().removeAccount(account.id).catch(() => {});
      setError(`You signed in to Google as ${account.email}, not ${typed}.`);
      return;
    }
    await useEmailStore.getState().loadAccounts();
    try {
      await onConnected(account);
    } catch (err: any) {
      setError(connectErrorMessage(err));
    }
  }

  const shownError = error || oauthError;

  const emailField = (
    <div className="comp-add-email-modal__field comp-add-email-modal__field--email">
      <label className="comp-add-email-modal__label font-medium block mb-1">Email address</label>
      <input autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
        type="email"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          onEmailChange?.(e.target.value);
        }}
        placeholder={method === "custom" ? "you@example.com" : "you@gmail.com"}
        className={`${inputClass} comp-add-email-modal__input--email`}
        readOnly={!!fixedAddress}
        required
      />
    </div>
  );

  const displayNameField = (
    <div className="comp-add-email-modal__field comp-add-email-modal__field--display-name">
      <label className="comp-add-email-modal__label font-medium block mb-1">Display name</label>
      <input autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
        type="text"
        value={displayName}
        onChange={(e) => setDisplayName(e.target.value)}
        placeholder="Your name (optional)"
        className={`${inputClass} comp-add-email-modal__input--display-name`}
      />
    </div>
  );

  const errorBox = shownError ? (
    <div className="comp-add-email-modal__error px-3 py-2 rounded-md bg-red-500/10 border border-red-500/20 text-red-400">
      {shownError}
    </div>
  ) : null;

  const submitButton = (label: string, disabled: boolean) => (
    <div className="comp-email-connect__footer flex justify-end gap-2 pt-1">
      <button
        type="submit"
        disabled={disabled}
        className="comp-add-email-modal__submit flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-primary text-primary-foreground font-medium hover:opacity-90 disabled:opacity-70"
      >
        {submitting && <Loader2 size={12} className="animate-spin" />}
        {submitting ? "Connecting…" : label}
      </button>
    </div>
  );

  return (
    <div className={variant === "page" ? "comp-email-connect flex-1 min-h-0 overflow-y-auto" : "comp-email-connect comp-email-connect--add"}>
      <div className={variant === "page"
        ? "comp-email-connect__inner max-w-[520px] mx-auto px-6 py-8 flex flex-col gap-4"
        : "comp-email-connect__inner flex flex-col gap-4"}
      >
        {variant === "page" && (
          <h2 className="comp-email-connect__title text-lg font-semibold">
            {fixedAddress ? `Connect ${fixedAddress} on this device` : "Connect an email account"}
          </h2>
        )}
        {emailField}
        {afterEmail}

        {!chosenMethod && <SegmentedToggle<Method>
          className="comp-email-connect__methods"
          full
          value={method}
          onChange={changeMethod}
          options={[
            {
              value: "gmail",
              label: (
                <span className="comp-email-connect__method-label inline-flex items-center gap-1.5">
                  Gmail app password
                  <span className="comp-email-connect__recommended rounded bg-primary/15 px-1.5 text-[11px] font-medium text-primary">Recommended</span>
                </span>
              ),
            },
            { value: "google-client", label: "Google client ID" },
            { value: "custom", label: "Custom IMAP" },
          ]}
        />}

        {method === "gmail" && (
          <form className="comp-add-email-modal__form comp-email-connect__gmail flex flex-col gap-3" onSubmit={handlePasswordSubmit}>
            <div className="comp-email-connect__steps rounded-md border border-border/50 bg-foreground/[0.03] px-3 py-2.5 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => openExternal(GOOGLE_APP_PASSWORDS_URL)}
                className="comp-email-connect__app-password-link inline-flex items-center gap-1.5 self-start font-medium underline"
              >
                Open Google App passwords <ExternalLink size={12} />
              </button>
              <ol className="comp-email-connect__steps-list list-decimal pl-5 opacity-90">
                <li>Sign in with the Gmail account you want to add.</li>
                <li>Type <span className="font-medium">RightPlace</span> as the app name and select Create.</li>
                <li>Copy the 16-character password and paste it below.</li>
              </ol>
              <p className="comp-email-connect__steps-note opacity-70">
                The page needs 2-Step Verification turned on in your Google Account.
              </p>
            </div>
            <div className="comp-add-email-modal__field comp-add-email-modal__field--password">
              <label className="comp-add-email-modal__label font-medium block mb-1">App password</label>
              <input autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="16 characters"
                className={`${inputClass} comp-add-email-modal__input--password`}
                required
              />
            </div>
            {displayNameField}
            {errorBox}
            {submitButton("Connect", submitting || !email.trim() || !password.trim())}
          </form>
        )}

        {method === "google-client" && (
          <form className="comp-add-email-modal__form comp-email-connect__google-client flex flex-col gap-3" onSubmit={handleGoogleClient}>
            <p className="comp-email-connect__google-client-help flex items-center gap-1.5 opacity-70">
              Your own OAuth client from Google Cloud
              <span title={GOOGLE_CLIENT_GUIDE} aria-label={GOOGLE_CLIENT_GUIDE} className="comp-email-connect__google-client-guide inline-flex">
                <Info size={13} />
              </span>
            </p>
            <Input
              className="comp-email-connect__google-client-id"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="Google client ID"
            />
            <Input
              className="comp-email-connect__google-client-secret"
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder="Google client secret"
            />
            {errorBox}
            <div className="comp-email-connect__footer flex justify-end gap-2 pt-1">
              {oauthLoading && (
                <button
                  type="button"
                  onClick={cancelOAuth}
                  className="comp-add-email-modal__oauth-cancel px-3 py-1.5 rounded-md hover:bg-foreground/5"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={oauthLoading || !email.trim() || !clientId.trim() || !clientSecret.trim()}
                className="comp-add-email-modal__oauth flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-primary text-primary-foreground font-medium hover:opacity-90 disabled:opacity-70"
              >
                {oauthLoading && <Loader2 size={12} className="animate-spin" />}
                {oauthLoading ? "Waiting for the browser…" : "Connect in browser"}
              </button>
            </div>
          </form>
        )}

        {method === "custom" && (
          <form className="comp-add-email-modal__form comp-email-connect__custom flex flex-col gap-3" onSubmit={handlePasswordSubmit}>
            <div className="comp-add-email-modal__field comp-add-email-modal__field--password">
              <label className="comp-add-email-modal__label font-medium block mb-1">Password</label>
              <input autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className={`${inputClass} comp-add-email-modal__input--password`}
                required
              />
            </div>
            {displayNameField}
            <div className="comp-add-email-modal__conn-section grid grid-cols-[1fr_auto_auto] gap-2">
              <div className="comp-add-email-modal__field comp-add-email-modal__field--imap-host">
                <label className="comp-add-email-modal__label font-medium block mb-1">IMAP host</label>
                <input type="text" value={imapHost} onChange={(e) => setImapHost(e.target.value)} placeholder="imap.example.com" className={`${inputClass} comp-add-email-modal__input--imap-host`} required autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
              </div>
              <div className="comp-add-email-modal__field comp-add-email-modal__field--imap-port">
                <label className="comp-add-email-modal__label font-medium block mb-1">Port</label>
                <input autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} type="number" value={imapPort} onChange={(e) => setImapPort(Number(e.target.value))} className="comp-add-email-modal__input comp-add-email-modal__input--imap-port w-20 px-3 py-2 rounded-md bg-foreground/[0.04] border border-border/50 outline-none focus:border-primary/50" />
              </div>
              <div className="comp-add-email-modal__field comp-add-email-modal__field--imap-security">
                <label className="comp-add-email-modal__label font-medium block mb-1">Security</label>
                <Select value={imapSecurity} onValueChange={setImapSecurity}>
                  <SelectTrigger className="comp-add-email-modal__security-select w-28 h-[38px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="tls">SSL/TLS</SelectItem>
                    <SelectItem value="starttls">StartTLS</SelectItem>
                    <SelectItem value="none">None</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="comp-add-email-modal__conn-section grid grid-cols-[1fr_auto_auto] gap-2">
              <div className="comp-add-email-modal__field comp-add-email-modal__field--smtp-host">
                <label className="comp-add-email-modal__label font-medium block mb-1">SMTP host</label>
                <input type="text" value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} placeholder="smtp.example.com" className={`${inputClass} comp-add-email-modal__input--smtp-host`} required autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
              </div>
              <div className="comp-add-email-modal__field comp-add-email-modal__field--smtp-port">
                <label className="comp-add-email-modal__label font-medium block mb-1">Port</label>
                <input autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} type="number" value={smtpPort} onChange={(e) => setSmtpPort(Number(e.target.value))} className="comp-add-email-modal__input comp-add-email-modal__input--smtp-port w-20 px-3 py-2 rounded-md bg-foreground/[0.04] border border-border/50 outline-none focus:border-primary/50" />
              </div>
              <div className="comp-add-email-modal__field comp-add-email-modal__field--smtp-security">
                <label className="comp-add-email-modal__label font-medium block mb-1">Security</label>
                <Select value={smtpSecurity} onValueChange={setSmtpSecurity}>
                  <SelectTrigger className="comp-add-email-modal__security-select w-28 h-[38px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="tls">SSL/TLS</SelectItem>
                    <SelectItem value="starttls">StartTLS</SelectItem>
                    <SelectItem value="none">None</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="comp-add-email-modal__test-section space-y-2">
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testing || !imapHost || !password}
                className="comp-add-email-modal__test-btn flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border/50 hover:bg-foreground/5 font-medium disabled:opacity-70"
              >
                {testing ? <Loader2 size={13} className="animate-spin" /> : <PlugZap size={13} />}
                {testing ? "Testing…" : "Test connection"}
              </button>
              {testResult && (
                <div className={`comp-add-email-modal__test-result px-3 py-2 rounded-md border ${testResult.ok ? "bg-green-500/10 border-green-500/20" : "bg-red-500/10 border-red-500/20"}`}>
                  {testResult.steps.map((s, i) => (
                    <div key={i} className="comp-add-email-modal__test-step flex items-center gap-1.5">
                      {s.ok ? <CheckCircle2 size={12} className="text-green-400 shrink-0" /> : <XCircle size={12} className="text-red-400 shrink-0" />}
                      <span className="comp-add-email-modal__test-step-name opacity-70">{s.step}</span>
                      {s.error && <span className="comp-add-email-modal__test-step-error text-red-400 break-words min-w-0" title={s.error}>— {connectErrorMessage(s.error)}</span>}
                      {s.step === "list_mailboxes" && s.ok && <span className="comp-add-email-modal__test-step-count opacity-70">— {s.count} mailboxes</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
            {errorBox}
            {submitButton("Connect", submitting || !email.trim() || !password.trim() || !testResult?.ok)}
          </form>
        )}
      </div>
    </div>
  );
}
