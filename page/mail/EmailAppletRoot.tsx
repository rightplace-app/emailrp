// Root of one Email Applet (owner, 2026-12-16: one Email Applet holds several
// email accounts; a new Email Applet starts with none and shows the Add email
// onboarding).
//
// Reads this Resource's `{ emailAddresses }` from its config. The address is
// the key because Resource config travels between devices while account ids
// are local to each device's mail.db. With no account on this device it shows
// the onboarding; otherwise the mail page for the accounts this device has.
// Every mount has its own jotai store, so two open Email Applets never share a
// selection.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Provider, createStore } from "jotai";
import { Loader2, Mail, Plus } from "lucide-react";
import { useConfirm } from "@rightplace/ui";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { callMethod } from "./lib/host";
import { useEmailStore, type Account } from "./stores/emailStore";
import { bindSelectionAtom, setBoundAccountsAtom } from "./stores/emailAtoms";
import EmailAppletPage from "./EmailAppletPage";
import AddEmailModal from "./AddEmailModal";
import type { Method } from "./ConnectEmailAccount";
import {
  addAddress,
  addressBoundElsewhere,
  configAddresses,
  reconcileAccounts,
  removeAddress,
  reorderAddresses,
  sameAddress,
} from "./lib/accountBinding";
import { EmailAppletActionsContext, type EmailAppletActions } from "./lib/appletActions";

export { sameAddress };

type RootState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; addresses: string[] };

export default function EmailAppletRoot({ ctx }: { ctx: AppletCtx }) {
  const resourceId = ctx.resourceId ?? "";
  const [state, setState] = useState<RootState>({ kind: "loading" });
  const loadAccounts = useEmailStore((s) => s.loadAccounts);
  const accounts = useEmailStore((s) => s.accounts);
  const confirm = useConfirm();
  const [adding, setAdding] = useState<{ fixedAddress: string | null; method?: Method } | null>(null);

  const load = useCallback(async () => {
    const resource = ctx.sdk.resource;
    if (!resource || !resourceId) {
      setState({ kind: "error", message: "This Email Applet has no Resource." });
      return;
    }
    try {
      const config = await resource.getConfig<Record<string, unknown>>(resourceId);
      await loadAccounts();
      setState({ kind: "ready", addresses: configAddresses(config) });
    } catch (err) {
      setState({ kind: "error", message: String(err) });
    }
  }, [ctx, resourceId, loadAccounts]);

  useEffect(() => {
    void load();
    // Remove accounts that no Email Applet lists any more.
    void reconcileAccounts(ctx).catch((err) => {
      console.warn("[@rightplace/email] account reconcile skipped:", err);
    });
    // Reading the columns creates their database. Core turns syncing on only
    // when it exists, and the table view may never have been opened.
    void callMethod("listTableColumns").catch((err) => {
      console.warn("[@rightplace/email] columns database not ready:", err);
    });
  }, [load]);

  const addresses = state.kind === "ready" ? state.addresses : [];
  const local = useMemo(
    () => addresses
      .map((address) => accounts.find((a) => sameAddress(a.email, address)))
      .filter((a): a is Account => !!a),
    [addresses, accounts],
  );
  const accountIds = useMemo(() => local.map((a) => a.id), [local]);
  const missingAddresses = useMemo(
    () => addresses.filter((address) => !accounts.some((a) => sameAddress(a.email, address))),
    [addresses, accounts],
  );

  const checkAddress = useCallback(async (address: string) => {
    if (await addressBoundElsewhere(ctx, resourceId, address)) {
      throw new Error("EMAIL_ACCOUNT_ALREADY_CONNECTED");
    }
  }, [ctx, resourceId]);

  const onConnected = useCallback(
    async (account: Account) => {
      const fixed = adding?.fixedAddress ?? null;
      try {
        if (fixed && !sameAddress(fixed, account.email)) {
          throw new Error(`EMAIL_ADDRESS_MISMATCH: This account is ${fixed}; you signed in as ${account.email}.`);
        }
        // Another Email Applet lists this address: leave its account alone.
        if (await addressBoundElsewhere(ctx, resourceId, account.email)) {
          throw new Error("EMAIL_ACCOUNT_ALREADY_CONNECTED");
        }
        const next = await addAddress(ctx, resourceId, account.email);
        setState({ kind: "ready", addresses: next });
      } catch (err) {
        // The account must not outlive a failed listing.
        await useEmailStore.getState().removeAccount(account.id).catch(() => {});
        throw err;
      }
      await loadAccounts().catch(() => {});
      const { syncMailboxList, startSync, loadMailboxes } = useEmailStore.getState();
      void syncMailboxList(account.id).then(() => {
        startSync(account.id);
        loadMailboxes(account.id);
      }).catch(() => {});
    },
    [ctx, resourceId, adding, loadAccounts],
  );

  const removeFromApplet = useCallback(async (account: Account) => {
    const ok = await confirm({
      title: `Remove ${account.email}?`,
      description: "Its mail is removed from this device. The mailbox on the server is not changed.",
      confirmLabel: "Remove",
      variant: "danger",
      kind: "email.remove-account",
    });
    if (!ok) return;
    const next = await removeAddress(ctx, resourceId, account.email);
    setState({ kind: "ready", addresses: next });
    const store = useEmailStore.getState();
    await store.stopSync(account.id).catch(() => {});
    await store.removeAccount(account.id).catch((err) => {
      console.warn("[@rightplace/email] account removal failed:", err);
    });
    await loadAccounts().catch(() => {});
  }, [ctx, resourceId, confirm, loadAccounts]);

  const switchMethod = useCallback(async (account: Account, method: Method) => {
    const ok = await confirm({
      title: `Connect ${account.email} another way?`,
      description: "Its current connection is removed from this device and you sign in again. Its mail is downloaded again; nothing changes on the server.",
      confirmLabel: "Continue",
      variant: "warning",
      kind: "email.switch-method",
    });
    if (!ok) return;
    // The address stays listed in this Applet; only the local connection goes.
    const store = useEmailStore.getState();
    await store.stopSync(account.id).catch(() => {});
    await store.removeAccount(account.id);
    await loadAccounts().catch(() => {});
    setAdding({ fixedAddress: account.email, method });
  }, [confirm, loadAccounts]);

  const reorderAccounts = useCallback(async (emails: string[]) => {
    const next = await reorderAddresses(ctx, resourceId, emails);
    setState({ kind: "ready", addresses: next });
  }, [ctx, resourceId]);

  const actions = useMemo<EmailAppletActions>(() => ({
    openAddEmail: (fixedAddress) => setAdding({ fixedAddress: fixedAddress ?? null }),
    switchMethod,
    reorderAccounts,
    removeFromApplet,
    missingAddresses,
  }), [switchMethod, reorderAccounts, removeFromApplet, missingAddresses]);

  const modal = (
    <AddEmailModal
      open={adding !== null}
      onClose={() => setAdding(null)}
      onConnected={onConnected}
      checkAddress={checkAddress}
      fixedAddress={adding?.fixedAddress ?? null}
      initialMethod={adding?.method ?? null}
    />
  );

  if (state.kind === "loading") {
    return (
      <div className="comp-email-applet__loading flex-1 flex items-center justify-center h-full">
        <Loader2 size={16} className="animate-spin opacity-70" />
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div className="comp-email-applet__error flex-1 flex items-center justify-center h-full p-4 text-center">
        <span className="opacity-90">{state.message}</span>
      </div>
    );
  }
  return (
    <EmailAppletActionsContext.Provider value={actions}>
      {accountIds.length === 0 ? (
        <EmailOnboarding missingAddresses={missingAddresses} onAdd={actions.openAddEmail} />
      ) : (
        <BoundMailPage resourceId={resourceId} accountIds={accountIds} />
      )}
      {modal}
    </EmailAppletActionsContext.Provider>
  );
}

/** First screen of an Email Applet with no account on this device. */
function EmailOnboarding({
  missingAddresses,
  onAdd,
}: {
  missingAddresses: string[];
  onAdd: (fixedAddress?: string | null) => void;
}) {
  return (
    <div className="comp-email-onboarding flex flex-col items-center justify-center h-full px-6 text-center gap-4">
      <div className="comp-email-onboarding__icon flex items-center justify-center w-14 h-14 rounded-full bg-primary/10 text-primary">
        <Mail size={26} />
      </div>
      <div className="comp-email-onboarding__text flex flex-col gap-1 max-w-[420px]">
        <h2 className="comp-email-onboarding__title text-lg font-semibold">Add an email account</h2>
        <p className="comp-email-onboarding__description opacity-70">
          Connect Gmail or any IMAP account. You can add more accounts to this Applet later.
        </p>
      </div>
      <button
        type="button"
        onClick={() => onAdd(null)}
        className="comp-email-onboarding__add flex items-center gap-1.5 px-4 py-2 rounded-md bg-primary text-primary-foreground font-medium hover:opacity-90"
      >
        <Plus size={15} /> Add email
      </button>
      {missingAddresses.length > 0 && (
        <div className="comp-email-onboarding__missing flex flex-col items-center gap-2 pt-2">
          <span className="comp-email-onboarding__missing-label opacity-70">Listed in this Applet, not connected on this device:</span>
          {missingAddresses.map((address) => (
            <button
              key={address}
              type="button"
              onClick={() => onAdd(address)}
              className="comp-email-onboarding__connect px-3 py-1.5 rounded-md border border-border/60 hover:bg-foreground/5"
            >
              Connect {address}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function BoundMailPage({ resourceId, accountIds }: { resourceId: string; accountIds: number[] }) {
  // One store per Resource; the account list updates it in place.
  const [store] = useState(() => {
    const s = createStore();
    s.set(bindSelectionAtom, { resourceId, accountIds });
    return s;
  });
  const key = accountIds.join(",");
  useEffect(() => {
    store.set(setBoundAccountsAtom, accountIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, key]);
  return (
    <Provider store={store}>
      <div className="comp-email-applet h-full w-full">
        <EmailAppletPage />
      </div>
    </Provider>
  );
}
