// The Add view of the Email Applet (owner, 2026-12-12: registering the email
// account belongs in the Add form). The host mounts the page with
// `tabPath: "add"` in the Add modal when `page/rp-views.json` declares it.
//
// Order: connect the account (no Resource exists yet, so the call is not
// limited to one), then create the Email Resource bound to its address, then
// close the view with the Resource id; the host opens it. If the Resource
// cannot be created, the account is removed so it does not outlive the form.
import { useEffect, useRef, useState } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { useEmailStore, type Account } from "./stores/emailStore";
import ConnectEmailAccount from "./ConnectEmailAccount";
import { addressBoundElsewhere, beginConnect, endConnect } from "./lib/accountBinding";

export default function AddEmailView({ ctx }: { ctx: AppletCtx }) {
  const [name, setName] = useState("");
  // The name follows the email address until the user types a name of their own.
  const [nameEdited, setNameEdited] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // The modal sizes itself to the form (each tab has a different height).
  useEffect(() => {
    const el = rootRef.current;
    const view = ctx.view;
    if (!el || !view) return;
    const report = () => view.setHeight(Math.ceil(el.scrollHeight));
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ctx]);

  // The frame grows to the form (setHeight above), so only the modal scrolls, at its
  // outer edge; a scrollbar of the frame's own would sit inside the modal.
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const before = [html.style.overflow, body.style.overflow];
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      html.style.overflow = before[0];
      body.style.overflow = before[1];
    };
  }, []);

  // Keep the account reconcile of open Email pages in this frame away from the new account.
  useEffect(() => {
    beginConnect();
    return () => endConnect();
  }, []);

  const checkAddress = async (address: string) => {
    if (await addressBoundElsewhere(ctx, "", address)) {
      throw new Error("EMAIL_ACCOUNT_ALREADY_CONNECTED");
    }
  };

  const onConnected = async (account: Account) => {
    const resources = ctx.sdk.resources;
    const projectId = (ctx as { projectId?: string }).projectId ?? "";
    try {
      if (!resources?.create || !projectId) throw new Error("This form cannot create an Email Applet here.");
      if (await addressBoundElsewhere(ctx, "", account.email)) {
        throw new Error("EMAIL_ACCOUNT_ALREADY_CONNECTED");
      }
      const created = await resources.create({
        projectId,
        name: name.trim() || account.email,
        resourceType: "email",
        provider: "local",
        status: "active",
        configJson: JSON.stringify({ emailAddress: account.email }),
        origin: "bundle/@rightplace/email",
      });
      const { syncMailboxList, startSync } = useEmailStore.getState();
      void syncMailboxList(account.id).then(() => startSync(account.id)).catch(() => {});
      ctx.view?.close({ resourceId: created.id });
    } catch (err) {
      await useEmailStore.getState().removeAccount(account.id).catch(() => {});
      throw err;
    }
  };

  return (
    <div ref={rootRef} className="comp-email-add-view px-6 pt-5 pb-3">
      <ConnectEmailAccount
        variant="add"
        onConnected={onConnected}
        checkAddress={checkAddress}
        onEmailChange={(address) => {
          if (!nameEdited) setName(address.trim());
        }}
        afterEmail={
          <div className="comp-email-add-view__name">
            <label className="comp-email-add-view__label font-medium block mb-1">Name</label>
            <input autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameEdited(e.target.value.trim() !== "");
              }}
              placeholder="Same as the email address"
              className="comp-email-add-view__input w-full px-3 py-2 rounded-md bg-foreground/[0.04] border border-border/50 outline-none focus:border-primary/50 placeholder:opacity-70"
            />
          </div>
        }
      />
    </div>
  );
}
