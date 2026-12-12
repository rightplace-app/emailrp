// Root of one Email Applet (one-account-per-applet design 3.1-3.4).
//
// Reads this Resource's binding `{ emailAddress }` from its config. The
// address is the key because Resource config travels between devices while
// account ids are local to each device's mail.db. Without a local account for
// the address it shows the connect screen; with one it shows the mail page. Every mount has its own jotai store, so two open Email Applets never
// share a selection.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Provider, createStore } from "jotai";
import { Loader2 } from "lucide-react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { useEmailStore, type Account } from "./stores/emailStore";
import { bindSelectionAtom } from "./stores/emailAtoms";
import EmailAppletPage from "./EmailAppletPage";
import ConnectEmailAccount from "./ConnectEmailAccount";
import { addressBoundElsewhere, beginConnect, endConnect, reconcileAccounts } from "./lib/accountBinding";

interface Binding {
  accountId: number;
  emailAddress: string;
}

type RootState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  /** `emailAddress` is set when the Applet is bound but this device has no account for it. */
  | { kind: "unconnected"; emailAddress: string | null }
  | { kind: "connected"; binding: Binding };

function boundAddress(config: Record<string, unknown> | null | undefined): string | null {
  const v = config?.emailAddress;
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

export function sameAddress(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function localAccountFor(address: string): Account | undefined {
  return useEmailStore.getState().accounts.find((a) => sameAddress(a.email, address));
}

export default function EmailAppletRoot({ ctx }: { ctx: AppletCtx }) {
  const resourceId = ctx.resourceId ?? "";
  const [state, setState] = useState<RootState>({ kind: "loading" });
  const loadAccounts = useEmailStore((s) => s.loadAccounts);
  const accounts = useEmailStore((s) => s.accounts);

  const load = useCallback(async () => {
    const resource = ctx.sdk.resource;
    if (!resource || !resourceId) {
      setState({ kind: "error", message: "This Email Applet has no Resource." });
      return;
    }
    try {
      const config = await resource.getConfig<Record<string, unknown>>(resourceId);
      await loadAccounts();
      const address = boundAddress(config);
      const account = address ? localAccountFor(address) : undefined;
      setState(account
        ? { kind: "connected", binding: { accountId: account.id, emailAddress: account.email } }
        : { kind: "unconnected", emailAddress: address });
    } catch (err) {
      setState({ kind: "error", message: String(err) });
    }
  }, [ctx, resourceId, loadAccounts]);

  useEffect(() => {
    void load();
    // Remove accounts that no Email Applet holds any more (design 3.5).
    void reconcileAccounts(ctx).catch((err) => {
      console.warn("[@rightplace/email] account reconcile skipped:", err);
    });
  }, [load]);

  // The account was removed elsewhere (another device or a reconcile).
  useEffect(() => {
    if (state.kind !== "connected") return;
    if (!accounts.some((a) => a.id === state.binding.accountId)) {
      setState({ kind: "unconnected", emailAddress: state.binding.emailAddress });
    }
  }, [accounts, state]);

  const onConnected = useCallback(
    async (account: Account) => {
      const resource = ctx.sdk.resource;
      if (!resource) throw new Error("This Email Applet has no Resource.");
      // Another Email Applet holds this address: leave its account alone.
      if (await addressBoundElsewhere(ctx, resourceId, account.email)) {
        throw new Error("EMAIL_ACCOUNT_ALREADY_CONNECTED");
      }
      try {
        const { config, revision } = await resource.getConfigWithRevision<Record<string, unknown>>(resourceId);
        const address = boundAddress(config);
        if (address && !sameAddress(address, account.email)) {
          throw new Error(`EMAIL_ADDRESS_MISMATCH: This Email Applet is for ${address}; you signed in as ${account.email}.`);
        }
        if (!address) {
          await resource.compareAndSetConfig(resourceId, revision, { emailAddress: account.email });
        }
      } catch (err) {
        // The account must not outlive a failed binding.
        await useEmailStore.getState().removeAccount(account.id).catch(() => {});
        throw err;
      }
      const { syncMailboxList, startSync, loadMailboxes } = useEmailStore.getState();
      syncMailboxList(account.id).then(() => {
        startSync(account.id);
        loadMailboxes(account.id);
      });
      setState({ kind: "connected", binding: { accountId: account.id, emailAddress: account.email } });
    },
    [ctx, resourceId],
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
  if (state.kind === "unconnected") {
    const checkAddress = async (address: string) => {
      if (await addressBoundElsewhere(ctx, resourceId, address)) {
        throw new Error("EMAIL_ACCOUNT_ALREADY_CONNECTED");
      }
    };
    return (
      <div className="comp-email-applet comp-email-applet--unconnected flex flex-col h-full">
        <ConnectWithGuard onConnected={onConnected} checkAddress={checkAddress} emailAddress={state.emailAddress} />
      </div>
    );
  }
  return <BoundMailPage resourceId={resourceId} binding={state.binding} />;
}

/** Holds off the reconcile while an account exists that is not bound yet. */
function ConnectWithGuard({
  onConnected,
  checkAddress,
  emailAddress,
}: {
  onConnected: (account: Account) => Promise<void>;
  checkAddress: (address: string) => Promise<void>;
  emailAddress: string | null;
}) {
  useEffect(() => {
    beginConnect();
    return () => endConnect();
  }, []);
  return <ConnectEmailAccount onConnected={onConnected} checkAddress={checkAddress} fixedAddress={emailAddress} />;
}

function BoundMailPage({ resourceId, binding }: { resourceId: string; binding: Binding }) {
  const store = useMemo(() => {
    const s = createStore();
    s.set(bindSelectionAtom, { resourceId, accountId: binding.accountId });
    return s;
  }, [resourceId, binding.accountId]);
  return (
    <Provider store={store}>
      <div className="comp-email-applet h-full w-full">
        <EmailAppletPage />
      </div>
    </Provider>
  );
}
