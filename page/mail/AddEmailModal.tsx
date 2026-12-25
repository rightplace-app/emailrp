// Add email: a stepped modal that connects one email account and lists it in
// this Email Applet (owner, 2026-12-16). Step 1 picks how to connect, step 2
// takes the account details (ConnectEmailAccount with that method), step 3
// confirms. `onConnected` lists the account in the Applet and throws when it
// cannot (the form then shows the error and the account is removed).
import { useEffect, useRef, useState } from "react";
import { Modal } from "@rightplace/ui";
import { ArrowLeft, CheckCircle2, ChevronRight, KeyRound, Mail, Server } from "lucide-react";
import type { Account } from "./stores/emailStore";
import ConnectEmailAccount, { type Method } from "./ConnectEmailAccount";
import { beginConnect, endConnect } from "./lib/accountBinding";
import type { SyncedAccount } from "./lib/accountSync";

type Step = "method" | "details" | "done";

const STEPS: { id: Step; label: string }[] = [
  { id: "method", label: "Choose how to connect" },
  { id: "details", label: "Account details" },
  { id: "done", label: "Done" },
];

const METHODS: { id: Method; title: string; text: string; icon: typeof Mail; recommended?: boolean }[] = [
  {
    id: "gmail",
    title: "Gmail with an app password",
    text: "Create an app password in your Google Account and paste it here.",
    icon: Mail,
    recommended: true,
  },
  {
    id: "google-client",
    title: "Gmail with your own Google client",
    text: "Sign in through Google with an OAuth client you created in Google Cloud.",
    icon: KeyRound,
  },
  {
    id: "custom",
    title: "Other email (IMAP and SMTP)",
    text: "Any provider that offers IMAP and SMTP with a password.",
    icon: Server,
  },
];

export interface AddEmailModalProps {
  open: boolean;
  onClose: () => void;
  /** Lists the connected account in this Applet; throws when it cannot. */
  onConnected: (account: Account) => Promise<void>;
  /** Throws when the address may not be connected here. */
  checkAddress: (address: string) => Promise<void>;
  /** Connect this address (listed in the Applet, not connected on this device). */
  fixedAddress?: string | null;
  /** Start at the details step with this method (switching an account's method). */
  initialMethod?: Method | null;
  /** The address as another computer connected it: its settings fill the form. Never a secret. */
  prefill?: SyncedAccount | null;
}

export default function AddEmailModal({ open, onClose, onConnected, checkAddress, fixedAddress = null, initialMethod = null, prefill = null }: AddEmailModalProps) {
  const [step, setStep] = useState<Step>("method");
  const [method, setMethod] = useState<Method>("gmail");
  const [connected, setConnected] = useState<Account | null>(null);

  // Each opening starts at the first step.
  useEffect(() => {
    if (!open) return;
    setStep(initialMethod ? "details" : "method");
    setMethod(initialMethod ?? "gmail");
    setConnected(null);
  }, [open, initialMethod]);

  // Keep the account reconcile away from an account that is not listed yet.
  useEffect(() => {
    if (!open) return;
    beginConnect();
    return () => endConnect();
  }, [open]);

  const stepIndex = STEPS.findIndex((s) => s.id === step);

  // Each step focuses its first field the user can type in (UI guideline:
  // forms focus their first input when they appear).
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || step !== "details") return;
    const frame = requestAnimationFrame(() => {
      const field = bodyRef.current?.querySelector<HTMLElement>(
        "input:not([type=hidden]):not([readonly]):not([disabled]), textarea:not([readonly]):not([disabled])",
      );
      field?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, step, method]);

  return (
    <Modal open={open} onClose={onClose} size="lg" height={600} aria-label="Add email" className="comp-email-add-modal flex flex-col">
      <div className="comp-email-add-modal__header shrink-0 px-6 pt-5 pb-4 border-b border-border/40">
        <h3 className="comp-email-add-modal__title text-base font-semibold">
          {fixedAddress ? `Connect ${fixedAddress} on this device` : "Add email"}
        </h3>
        <ol className="comp-email-add-modal__steps mt-3 flex items-center gap-2">
          {STEPS.map((s, i) => (
            <li key={s.id} className="comp-email-add-modal__step flex items-center gap-2">
              <span
                className={`comp-email-add-modal__step-number flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-medium ${
                  i <= stepIndex ? "bg-primary text-primary-foreground" : "bg-foreground/10"
                }`}
              >
                {i + 1}
              </span>
              <span className={`comp-email-add-modal__step-label ${i === stepIndex ? "font-medium" : "opacity-70"}`}>{s.label}</span>
              {i < STEPS.length - 1 && <ChevronRight size={13} className="comp-email-add-modal__step-sep opacity-70" />}
            </li>
          ))}
        </ol>
      </div>

      <div ref={bodyRef} className="comp-email-add-modal__body flex-1 min-h-0 overflow-y-auto px-6 py-5">
        {step === "method" && (
          <div className="comp-email-add-modal__methods flex flex-col gap-3">
            {METHODS.map((m) => {
              const Icon = m.icon;
              const selected = m.id === method;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMethod(m.id)}
                  onDoubleClick={() => {
                    setMethod(m.id);
                    setStep("details");
                  }}
                  className={`comp-email-add-modal__method flex items-start gap-3 w-full rounded-lg border px-4 py-3 text-left ${
                    selected ? "border-primary bg-primary/5" : "border-border/60 hover:bg-foreground/[0.03]"
                  }`}
                  aria-pressed={selected}
                >
                  <Icon size={18} className="comp-email-add-modal__method-icon mt-0.5 shrink-0 opacity-80" />
                  <span className="comp-email-add-modal__method-text flex flex-col gap-0.5 min-w-0">
                    <span className="comp-email-add-modal__method-title font-medium flex items-center gap-2">
                      {m.title}
                      {m.recommended && (
                        <span className="comp-email-add-modal__recommended rounded bg-primary/15 px-1.5 text-[11px] font-medium text-primary">
                          Recommended
                        </span>
                      )}
                    </span>
                    <span className="comp-email-add-modal__method-description opacity-70">{m.text}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {step === "details" && (
          <div className="comp-email-add-modal__details flex flex-col gap-3">
            <button
              type="button"
              onClick={() => setStep("method")}
              className="comp-email-add-modal__back inline-flex items-center gap-1.5 self-start opacity-80 hover:opacity-100"
            >
              <ArrowLeft size={13} /> {METHODS.find((m) => m.id === method)?.title}
            </button>
            <ConnectEmailAccount
              key={method}
              variant="modal"
              method={method}
              fixedAddress={fixedAddress}
              prefill={prefill}
              checkAddress={checkAddress}
              onConnected={async (account) => {
                await onConnected(account);
                setConnected(account);
                setStep("done");
              }}
            />
          </div>
        )}

        {step === "done" && connected && (
          <div className="comp-email-add-modal__done flex flex-col items-center justify-center gap-3 h-full text-center">
            <CheckCircle2 size={36} className="comp-email-add-modal__done-icon text-green-500" />
            <p className="comp-email-add-modal__done-title text-base font-semibold">{connected.email} is connected</p>
            <p className="comp-email-add-modal__done-text opacity-70">Its mail is syncing now. You can add another account at any time.</p>
          </div>
        )}
      </div>

      {step !== "details" && (
        <div className="comp-email-add-modal__footer shrink-0 flex items-center justify-end gap-2 px-6 py-4 border-t border-border/40">
          {step === "method" && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="comp-email-add-modal__cancel px-4 py-1.5 rounded-md hover:bg-foreground/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setStep("details")}
                className="comp-email-add-modal__next px-4 py-1.5 rounded-md bg-primary text-primary-foreground font-medium hover:opacity-90"
              >
                Continue
              </button>
            </>
          )}
          {step === "done" && (
            <button
              type="button"
              onClick={onClose}
              className="comp-email-add-modal__finish px-4 py-1.5 rounded-md bg-primary text-primary-foreground font-medium hover:opacity-90"
            >
              Done
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}
