// Connect screen of an Email Applet that has no account yet
// (one-account-per-applet design 3.3). Copied from
// `../settings/AddEmailAccountModal.tsx` (2026-12-11) and edited: rendered in
// the page instead of a modal; Gmail signs in with the user's own Google
// client (own-google-client design 3.5); the result goes to `onConnected`,
// which binds it to this Applet.
import { useState } from "react";
import { invoke } from "./lib/host";
import { Loader2, Mail, CheckCircle2, XCircle, PlugZap, Info } from "lucide-react";
import { SiGmail } from "react-icons/si";
import { Input, Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@rightplace/ui";
import { useEmailStore, type AddAccountInput, type Account } from "./stores/emailStore";
import { useGoogleOAuthConnect } from "../settings/useGoogleOAuthConnect";
import { connectErrorMessage } from "./lib/connectErrors";

interface ConnectEmailAccountProps {
  /** Called with the connected account; the caller binds it to the Applet. */
  onConnected: (account: Account) => Promise<void>;
  /** Reconnect an existing account (its address is fixed). */
  reconnectAccountId?: number | null;
  /** The address this Applet is bound to, when it has no account on this device. */
  fixedAddress?: string | null;
  /** Throws when the address may not be connected here (bound to another Email Applet). */
  checkAddress?: (address: string) => Promise<void>;
}

const GOOGLE_CLIENT_GUIDE =
  "In Google Cloud console: create a project, enable the Gmail API, set up the OAuth consent screen " +
  "(user type Personal if offered; otherwise External with yourself as a test user, and Google then " +
  "asks you to sign in again every 7 days), then create an OAuth client of type Desktop app and copy " +
  "its client ID and secret here.";

interface ProviderPreset {
  label: string;
  provider: string;
  imapHost: string;
  imapPort: number;
  imapSecurity: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: string;
}

const PROVIDERS: ProviderPreset[] = [
  {
    label: "Gmail",
    provider: "gmail",
    imapHost: "imap.gmail.com",
    imapPort: 993,
    imapSecurity: "ssl",
    smtpHost: "smtp.gmail.com",
    smtpPort: 465,
    smtpSecurity: "ssl",
  },
  // TODO: re-enable when ready
  // {
  //   label: "Outlook / Hotmail",
  //   provider: "outlook",
  //   imapHost: "outlook.office365.com",
  //   imapPort: 993,
  //   imapSecurity: "ssl",
  //   smtpHost: "smtp.office365.com",
  //   smtpPort: 587,
  //   smtpSecurity: "starttls",
  // },
  // {
  //   label: "Yahoo Mail",
  //   provider: "yahoo",
  //   imapHost: "imap.mail.yahoo.com",
  //   imapPort: 993,
  //   imapSecurity: "ssl",
  //   smtpHost: "smtp.mail.yahoo.com",
  //   smtpPort: 465,
  //   smtpSecurity: "ssl",
  // },
  {
    label: "Custom IMAP",
    provider: "custom",
    imapHost: "",
    imapPort: 993,
    imapSecurity: "ssl",
    smtpHost: "",
    smtpPort: 465,
    smtpSecurity: "ssl",
  },
];

export default function ConnectEmailAccount({
  onConnected,
  reconnectAccountId = null,
  fixedAddress = null,
  checkAddress,
}: ConnectEmailAccountProps) {
  const addAccount = useEmailStore((s) => s.addAccount);
  const [step, setStep] = useState<"provider" | "credentials">("provider");
  const [selectedProvider, setSelectedProvider] = useState<ProviderPreset | null>(null);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");

  const [email, setEmail] = useState(fixedAddress ?? "");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [imapHost, setImapHost] = useState("");
  const [imapPort, setImapPort] = useState(993);
  const [imapSecurity, setImapSecurity] = useState("ssl");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpSecurity, setSmtpSecurity] = useState("ssl");
  const [submitting, setSubmitting] = useState(false);
  const { loading: oauthLoading, error: oauthError, connect: googleConnect, cancel: cancelOAuth } = useGoogleOAuthConnect();
  const [error, setError] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; steps: { step: string; ok: boolean; error?: string; count?: number; mailboxes?: string[] }[] } | null>(null);

  async function handleTestConnection() {
    if (!imapHost || !password) return;
    setTesting(true);
    setTestResult(null);
    try {
      const result = await invoke<typeof testResult>("email_test_connection_raw", {
        imapHost,
        imapPort,
        imapSecurity,
        username: email.trim() || "",
        password,
      });
      setTestResult(result);
    } catch (err: any) {
      setTestResult({ ok: false, steps: [{ step: "invoke", ok: false, error: err?.toString() }] });
    } finally {
      setTesting(false);
    }
  }

  function handleProviderSelect(preset: ProviderPreset) {
    setSelectedProvider(preset);
    setImapHost(preset.imapHost);
    setImapPort(preset.imapPort);
    setImapSecurity(preset.imapSecurity);
    setSmtpHost(preset.smtpHost);
    setSmtpPort(preset.smtpPort);
    setSmtpSecurity(preset.smtpSecurity);
    setStep("credentials");
  }

  async function handleGoogleOAuth() {
    setError("");
    const account = (await googleConnect({
      accountId: reconnectAccountId,
      ownClient: { clientId: clientId.trim(), clientSecret: clientSecret.trim() },
    })) as Account | null;
    if (!account) return; // cancelled / timed out / failed (oauthError is set on failure)
    await useEmailStore.getState().loadAccounts();
    try {
      await onConnected(account);
    } catch (err: any) {
      setError(connectErrorMessage(err));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;

    setSubmitting(true);
    setError("");

    try {
      const input: AddAccountInput = {
        email: email.trim(),
        displayName: displayName.trim() || undefined,
        provider: selectedProvider?.provider || "custom",
        authMethod: "password",
        imapHost,
        imapPort,
        imapSecurity,
        smtpHost,
        smtpPort,
        smtpSecurity,
        username: email.trim(),
        password,
      };
      await checkAddress?.(input.email);
      const account = await addAccount(input);
      await onConnected(account);
    } catch (err: any) {
      setError(connectErrorMessage(err) || "Failed to add account");
    } finally {
      setSubmitting(false);
    }
  }

  function handleBack() {
    setStep("provider");
    setSelectedProvider(null);
    setError("");
    setTestResult(null);
  }

  return (
    <div className="comp-email-connect flex-1 min-h-0 overflow-y-auto">
      <div className="comp-email-connect__inner max-w-[520px] mx-auto px-6 py-8 flex flex-col gap-4">
      <h2 className="comp-email-connect__title text-lg font-semibold">
        {fixedAddress ? `Connect ${fixedAddress} on this device` : "Connect an email account"}
      </h2>

      {step === "provider" ? (
        <div className="comp-email-connect__body flex flex-col gap-3">
          <div className="comp-email-connect__google-client flex flex-col gap-2">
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
            <p className="comp-email-connect__google-client-help flex items-center gap-1.5 opacity-70">
              Use a Desktop app client from your Google Cloud project
              <span title={GOOGLE_CLIENT_GUIDE} aria-label={GOOGLE_CLIENT_GUIDE} className="comp-email-connect__google-client-guide inline-flex">
                <Info size={13} />
              </span>
            </p>
          </div>

          <button
            onClick={handleGoogleOAuth}
            disabled={oauthLoading || !clientId.trim() || !clientSecret.trim()}
            className="comp-add-email-modal__oauth flex items-center justify-center gap-2 w-full px-3 py-2.5 rounded-md border border-border/50 hover:bg-foreground/5 font-medium disabled:opacity-70"
          >
            {oauthLoading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <SiGmail size={14} />
            )}
            {oauthLoading ? "Connecting…" : "Sign in with Google"}
          </button>

          {oauthLoading && (
            <button
              type="button"
              onClick={cancelOAuth}
              className="comp-add-email-modal__oauth-cancel w-full px-3 py-1.5 rounded-md text-foreground/70 hover:text-foreground hover:bg-foreground/5"
            >
              Cancel
            </button>
          )}

          <div className="comp-add-email-modal__divider flex items-center gap-3">
            <div className="comp-add-email-modal__divider-line flex-1 border-t border-border/30" />
            <span className="comp-add-email-modal__divider-label opacity-70">or use app password</span>
            <div className="comp-add-email-modal__divider-line flex-1 border-t border-border/30" />
          </div>

          <div className="comp-add-email-modal__providers flex flex-col gap-1.5">
            {PROVIDERS.map((preset) => (
              <button
                key={preset.provider}
                onClick={() => handleProviderSelect(preset)}
                className="comp-add-email-modal__provider flex items-center gap-3 w-full px-3 py-2.5 rounded-md border border-border/50 hover:bg-foreground/5 text-left"
              >
                {preset.provider === "gmail" ? <SiGmail size={14} /> : <Mail size={14} className="comp-add-email-modal__provider-icon opacity-70" />}
                <span className="comp-add-email-modal__provider-label font-medium">{preset.label}</span>
              </button>
            ))}
          </div>

          {(error || oauthError) && (
            <div className="comp-add-email-modal__error px-3 py-2 rounded-md bg-red-500/10 border border-red-500/20 text-red-400">
              {error || connectErrorMessage(oauthError)}
            </div>
          )}
        </div>
      ) : (
        <form className="comp-add-email-modal__form" onSubmit={handleSubmit}>
          <div className="comp-email-connect__body flex flex-col gap-3">
            <div className="comp-add-email-modal__form-header flex items-center gap-2">
              <button
                type="button"
                onClick={handleBack}
                className="comp-add-email-modal__back"
              >
                &larr; Back
              </button>
              <span className="comp-add-email-modal__form-provider font-medium">
                {selectedProvider?.label}
              </span>
            </div>

            <div className="comp-add-email-modal__field comp-add-email-modal__field--email">
              <label className="comp-add-email-modal__label font-medium block mb-1">
                Email address
              </label>
              <input autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="comp-add-email-modal__input comp-add-email-modal__input--email w-full px-3 py-2 rounded-md bg-foreground/[0.04] border border-border/50 outline-none focus:border-primary/50 placeholder:opacity-70"
                required
              />
            </div>

            <div className="comp-add-email-modal__field comp-add-email-modal__field--display-name">
              <label className="comp-add-email-modal__label font-medium block mb-1">
                Display name
              </label>
              <input autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
                className="comp-add-email-modal__input comp-add-email-modal__input--display-name w-full px-3 py-2 rounded-md bg-foreground/[0.04] border border-border/50 outline-none focus:border-primary/50 placeholder:opacity-70"
              />
            </div>

            <div className="comp-add-email-modal__field comp-add-email-modal__field--password">
              <label className="comp-add-email-modal__label font-medium block mb-1">
                Password
              </label>
              <input autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="App password or account password"
                className="comp-add-email-modal__input comp-add-email-modal__input--password w-full px-3 py-2 rounded-md bg-foreground/[0.04] border border-border/50 outline-none focus:border-primary/50 placeholder:opacity-70"
                required
              />
              {selectedProvider?.provider === "gmail" && (
                <p className="comp-add-email-modal__password-hint mt-1 opacity-70">
                  For Gmail, use an app password from your Google Account settings.
                </p>
              )}
            </div>

            {selectedProvider?.provider === "custom" && (
              <>
                <div className="comp-add-email-modal__conn-section grid grid-cols-[1fr_auto_auto] gap-2">
                  <div className="comp-add-email-modal__field comp-add-email-modal__field--imap-host">
                    <label className="comp-add-email-modal__label font-medium block mb-1">IMAP host</label>
                    <input type="text" value={imapHost} onChange={(e) => setImapHost(e.target.value)} placeholder="imap.example.com" className="comp-add-email-modal__input comp-add-email-modal__input--imap-host w-full px-3 py-2 rounded-md bg-foreground/[0.04] border border-border/50 outline-none focus:border-primary/50 placeholder:opacity-70" required autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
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
                        <SelectItem value="ssl">SSL/TLS</SelectItem>
                        <SelectItem value="starttls">StartTLS</SelectItem>
                        <SelectItem value="none">None</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="comp-add-email-modal__conn-section grid grid-cols-[1fr_auto_auto] gap-2">
                  <div className="comp-add-email-modal__field comp-add-email-modal__field--smtp-host">
                    <label className="comp-add-email-modal__label font-medium block mb-1">SMTP host</label>
                    <input type="text" value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} placeholder="smtp.example.com" className="comp-add-email-modal__input comp-add-email-modal__input--smtp-host w-full px-3 py-2 rounded-md bg-foreground/[0.04] border border-border/50 outline-none focus:border-primary/50 placeholder:opacity-70" required autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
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
                        <SelectItem value="ssl">SSL/TLS</SelectItem>
                        <SelectItem value="starttls">StartTLS</SelectItem>
                        <SelectItem value="none">None</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </>
            )}

            {/* Test Connection (for custom IMAP) */}
            {selectedProvider?.provider === "custom" && (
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
                        {s.error && <span className="comp-add-email-modal__test-step-error text-red-400 truncate">— {s.error}</span>}
                        {s.step === "list_mailboxes" && s.ok && <span className="comp-add-email-modal__test-step-count opacity-70">— {s.count} mailboxes</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {error && (
              <div className="comp-add-email-modal__error px-3 py-2 rounded-md bg-red-500/10 border border-red-500/20 text-red-400">
                {error}
              </div>
            )}
          </div>

          <div className="comp-email-connect__footer flex justify-end gap-2 pt-4">
            <button
              type="submit"
              disabled={submitting || !email.trim() || !password.trim() || (selectedProvider?.provider === "custom" && !testResult?.ok)}
              className="comp-add-email-modal__submit flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-primary text-primary-foreground font-medium hover:opacity-90 disabled:opacity-70"
            >
              {submitting && <Loader2 size={12} className="animate-spin" />}
              {submitting ? "Connecting…" : "Connect"}
            </button>
          </div>
        </form>
      )}
      </div>
    </div>
  );
}
