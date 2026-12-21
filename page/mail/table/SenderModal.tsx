// About one sender, opened from the table's From column: the address, how much
// mail went each way, the latest conversations, and what to do next.
import { useEffect, useState } from "react";
import { Copy, Loader2, Pencil, Search, X } from "lucide-react";
import { Button, Modal, useToast } from "@rightplace/ui";
import { emailCtx } from "../lib/host";
import { callEmail } from "../lib/emailMethods";
import { decodeMimeHeader, getAvatarStyle, senderInitials, senderName } from "../lib/emailUtils";
import { formatDate } from "../lib/rowText";
import { useOpenCompose } from "../hooks/useOpenCompose";

interface Sender {
  names: string[];
  received: number;
  sent: number;
  firstDate: string | null;
  lastDate: string | null;
  recent: { threadId: number; date: string | null; subject: string | null; hasUnread: boolean }[];
}

interface Props {
  address: string;
  name: string | null;
  mailboxId: number;
  onClose: () => void;
  onOpenThread: (threadId: number) => void;
  onFindAll: () => void;
}

export default function SenderModal({ address, name, mailboxId, onClose, onOpenThread, onFindAll }: Props) {
  const [sender, setSender] = useState<Sender | null>(null);
  const [error, setError] = useState<string | null>(null);
  const openCompose = useOpenCompose();
  const showToast = useToast();

  useEffect(() => {
    let stale = false;
    callEmail<Sender>("getSender", { mailboxId, address })
      .then((result) => { if (!stale) setSender(result); })
      .catch((err) => { if (!stale) setError(String(err instanceof Error ? err.message : err)); });
    return () => { stale = true; };
  }, [mailboxId, address]);

  const copy = async () => {
    try {
      const { clipboard } = emailCtx().sdk as unknown as { clipboard?: { write(text: string): Promise<void> } };
      if (!clipboard) throw new Error("This host has no clipboard for Applets.");
      await clipboard.write(address);
      showToast({ title: "Copied address", severity: "success" });
    } catch (err) {
      showToast({ title: "Couldn't copy the address", message: String(err), severity: "error" });
    }
  };
  const title = senderName(name, address);
  const others = (sender?.names ?? []).map(decodeMimeHeader).filter((n) => n !== title);
  const facts: [string, string][] = sender ? [
    ["Received", sender.received.toLocaleString()],
    ["Sent", sender.sent.toLocaleString()],
    ["First email", formatDate(sender.firstDate) || "None"],
    ["Last email", formatDate(sender.lastDate) || "None"],
  ] : [];

  return (
    <Modal open onClose={onClose} size="md" aria-label={`Sender ${address}`} className="comp-email-sender">
      <Modal.Body>
        <div className="comp-email-sender__body flex flex-col gap-4">
          <div className="comp-email-sender__identity flex items-center gap-3">
            <div className="comp-email-sender__avatar flex size-10 shrink-0 items-center justify-center rounded-full font-medium" style={getAvatarStyle(address)}>
              {senderInitials(name, address)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="comp-email-sender__name truncate font-semibold">{title}</p>
              <p className="comp-email-sender__address select-text break-all opacity-80">{address}</p>
              {others.length > 0 && <p className="comp-email-sender__other-names truncate opacity-70">Also {others.join(", ")}</p>}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" title="Close" className="comp-email-sender__close flex size-6 shrink-0 items-center justify-center self-start rounded hover:bg-foreground/[0.06]">
              <X size={14} />
            </button>
          </div>

          <div className="comp-email-sender__actions flex flex-wrap gap-2">
            <Button size="sm" onClick={() => { onClose(); void openCompose({ mode: "new", replyToId: null, to: [address] }); }}>
              <Pencil size={13} />Write email
            </Button>
            <Button size="sm" variant="outline" onClick={onFindAll}><Search size={13} />Find all</Button>
            <Button size="sm" variant="outline" onClick={() => void copy()}><Copy size={13} />Copy address</Button>
          </div>

          {error ? (
            <p role="alert" className="comp-email-sender__error">{error}</p>
          ) : !sender ? (
            <Loader2 size={16} className="comp-email-sender__loading mx-auto my-6 animate-spin opacity-70" />
          ) : (
            <>
              <dl className="comp-email-sender__facts grid grid-cols-4 gap-2">
                {facts.map(([label, value]) => (
                  <div key={label} className="comp-email-sender__fact min-w-0">
                    <dt className="opacity-70">{label}</dt>
                    <dd className="truncate font-medium tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              {sender.recent.length > 0 && (
                <section className="comp-email-sender__recent">
                  <h3 className="mb-1 opacity-70">Recent in this mailbox</h3>
                  <ul>
                    {sender.recent.map((thread) => {
                      const subject = decodeMimeHeader(thread.subject) || "(no subject)";
                      return (
                        <li key={thread.threadId}>
                          <button
                            type="button"
                            data-rp-id={String(thread.threadId)}
                            data-rp-type="email.thread"
                            data-rp-label={subject}
                            onClick={() => onOpenThread(thread.threadId)}
                            className="comp-email-sender__thread flex w-full items-center gap-3 rounded px-2 py-1.5 text-left hover:bg-foreground/[0.05]"
                          >
                            <span className={`min-w-0 flex-1 truncate ${thread.hasUnread ? "font-semibold" : ""}`}>{subject}</span>
                            <span className="shrink-0 tabular-nums opacity-70">{formatDate(thread.date)}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      </Modal.Body>
    </Modal>
  );
}
