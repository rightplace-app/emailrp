// Remove an account while the Email Applet syncs (owner, 2026-12-24): the
// person says whether it leaves this computer only, or the Applet on all their
// computers. Nothing is preselected. The other computers never delete by
// themselves: each asks once ("Removed on another computer").
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Modal } from "@rightplace/ui";
import type { Account } from "./stores/emailStore";
import type { RemovalFacts } from "./lib/accountSync";

export type RemoveChoice = "here" | "everywhere";

const CHOICES: { id: RemoveChoice; title: string; text: string[] }[] = [
  {
    id: "here",
    title: "From this computer only",
    text: ["Its mail and sign-in are removed from this computer. Your other computers keep it."],
  },
  {
    id: "everywhere",
    title: "From all my computers",
    text: [
      "It is taken out of this Applet. Each other computer asks once before it removes its copy.",
      "A lost computer is not cleared this way: change the password at the mail provider and remove that computer in Devices.",
    ],
  },
];

/** What is lost for good, as sentences. `facts` null: the counts could not be read. */
export function lossLines(facts: RemovalFacts | null): string[] {
  if (!facts) {
    return ["Drafts not saved at the mail provider and mail still waiting to be sent from this computer will be lost."];
  }
  const lines: string[] = [];
  if (facts.unsavedDrafts === 1) {
    lines.push("1 draft has changes that are not saved at the mail provider. It will be lost.");
  } else if (facts.unsavedDrafts > 1) {
    lines.push(`${facts.unsavedDrafts} drafts have changes that are not saved at the mail provider. They will be lost.`);
  }
  if (facts.waitingToSend === null) {
    lines.push("Mail still waiting to be sent from this computer will not be sent.");
  } else if (facts.waitingToSend === 1) {
    lines.push("1 message is still waiting to be sent. It will not be sent.");
  } else if (facts.waitingToSend > 1) {
    lines.push(`${facts.waitingToSend} messages are still waiting to be sent. They will not be sent.`);
  }
  return lines;
}

export default function RemoveAccountDialog({
  account,
  facts,
  onClose,
  onRemove,
}: {
  /** The account to remove; null closes the window. */
  account: Account | null;
  facts: RemovalFacts | null;
  onClose: () => void;
  /** Does the removal; a thrown error is shown and the window stays. */
  onRemove: (choice: RemoveChoice) => Promise<void>;
}) {
  const [choice, setChoice] = useState<RemoveChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Each opening starts with nothing chosen.
  useEffect(() => {
    setChoice(null);
    setBusy(false);
    setError("");
  }, [account?.id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!choice || busy) return;
    setBusy(true);
    setError("");
    try {
      await onRemove(choice);
      onClose();
    } catch (err: any) {
      setError(err?.message || String(err) || "The account could not be removed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={account !== null} onClose={busy ? () => {} : onClose} maxWidth={560} aria-label="Remove account">
      <form className="comp-email-remove-account" onSubmit={submit}>
        <Modal.Header>Remove {account?.email}</Modal.Header>
        <Modal.Body>
          <div className="comp-email-remove-account__choices flex flex-col gap-2" role="radiogroup" aria-label="Where to remove it">
            {CHOICES.map((c) => {
              const selected = choice === c.id;
              return (
                <label
                  key={c.id}
                  className={`comp-email-remove-account__choice comp-email-remove-account__choice--${c.id} flex items-start gap-3 rounded-lg border px-4 py-3 cursor-pointer ${
                    selected ? "border-primary bg-primary/5" : "border-border/60 hover:bg-foreground/[0.03]"
                  }`}
                >
                  <input
                    type="radio"
                    name="email-remove-account-choice"
                    className="comp-email-remove-account__radio mt-1 shrink-0"
                    checked={selected}
                    disabled={busy}
                    onChange={() => setChoice(c.id)}
                  />
                  <span className="comp-email-remove-account__choice-text flex flex-col gap-1 min-w-0">
                    <span className="comp-email-remove-account__choice-title font-medium">{c.title}</span>
                    {c.text.map((line) => (
                      <span key={line} className="comp-email-remove-account__choice-description opacity-70">{line}</span>
                    ))}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="comp-email-remove-account__facts flex flex-col gap-1 pt-3">
            {lossLines(facts).map((line) => (
              <p key={line} className="comp-email-remove-account__loss text-amber-500">{line}</p>
            ))}
            <p className="comp-email-remove-account__mailbox opacity-70">The mailbox at the mail provider is not changed.</p>
          </div>

          {error && (
            <div className="comp-email-remove-account__error mt-3 px-3 py-2 rounded-md bg-red-500/10 border border-red-500/20 text-red-400">
              {error}
            </div>
          )}
        </Modal.Body>

        <Modal.Footer className="justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="comp-email-remove-account__cancel px-3 py-1.5 rounded-md hover:bg-foreground/5"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!choice || busy}
            className="comp-email-remove-account__submit flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-red-600 text-white font-medium hover:opacity-90 disabled:opacity-70"
          >
            {busy && <Loader2 size={12} className="animate-spin" />}
            {busy ? "Removing…" : "Remove"}
          </button>
        </Modal.Footer>
      </form>
    </Modal>
  );
}
