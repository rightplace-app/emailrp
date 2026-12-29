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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Provider, createStore, useAtomValue, useSetAtom } from "jotai";
import { Loader2, Mail, Plus } from "lucide-react";
import { useConfirm } from "@rightplace/ui";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { callMethod } from "./lib/host";
import { useEmailStore, type Account } from "./stores/emailStore";
import {
  bindSelectionAtom,
  openLinkedMailAtom,
  selectedMailboxIdAtom,
  setBoundAccountsAtom,
} from "./stores/emailAtoms";
import { linkedMail, type LinkedMail } from "./lib/linkedMail";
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
import {
  noteConnected,
  noteEdited,
  readSyncedList,
  removalFacts,
  syncAccounts,
  type RemovalFacts,
  type SyncedAccount,
  type SyncedList,
} from "./lib/accountSync";
import { callEmail } from "./lib/emailMethods";
import { methodOf } from "./lib/connectMethod";
import RemoveAccountDialog, { type RemoveChoice } from "./RemoveAccountDialog";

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
  const [adding, setAdding] = useState<{ fixedAddress: string | null; method?: Method; prefill?: SyncedAccount | null } | null>(null);
  // The list this Applet shares with the person's other computers, as last read.
  const [synced, setSynced] = useState<SyncedList>({ syncOn: false, accounts: [] });
  const [removing, setRemoving] = useState<{ account: Account; facts: RemovalFacts | null } | null>(null);
  // A removal that failed: the account is still on this computer, and the person is told.
  const [removeError, setRemoveError] = useState<{ address: string; message: string } | null>(null);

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

  // Bring this computer and the shared account list together. A failure changes
  // nothing on screen, as with the reconcile.
  const runSync = useCallback(async (opts: { publish?: boolean } = {}) => {
    if (!resourceId) return;
    try {
      const result = await syncAccounts(ctx, resourceId, opts);
      setSynced({ syncOn: result.syncOn, accounts: result.accounts });
      if (result.changed) await load();
    } catch (err) {
      console.warn("[@rightplace/email] account sync skipped:", err);
    }
  }, [ctx, resourceId, load]);
  const runSyncRef = useRef(runSync);
  runSyncRef.current = runSync;

  useEffect(() => {
    void load();
    // Reading the columns creates their database. Core turns syncing on only
    // when it exists, and the table view may never have been opened.
    void callMethod("listTableColumns").catch((err) => {
      console.warn("[@rightplace/email] columns database not ready:", err);
    });
    // Remove accounts that no Email Applet lists any more; then the shared list.
    void reconcileAccounts(ctx)
      .catch((err) => {
        console.warn("[@rightplace/email] account reconcile skipped:", err);
      })
      .then(() => runSyncRef.current({ publish: true }));
  }, [load]);

  // Rows that arrive from another computer, or a write made outside this page.
  useEffect(() => {
    const refresh = () => {
      void runSyncRef.current();
    };
    const sdk = ctx.sdk as unknown as {
      dataChanges?: { subscribe(cb: () => void): Promise<() => void> };
      resourceSync?: { onChanged?(cb: () => void): Promise<() => void> };
    };
    const offData = sdk.dataChanges?.subscribe(refresh);
    const offSync = sdk.resourceSync?.onChanged?.(refresh);
    return () => {
      void offData?.then((fn) => fn()).catch(() => {});
      void offSync?.then((fn) => fn()).catch(() => {});
    };
  }, [ctx]);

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
  // Connected here, taken out of the Applet on another computer: they keep
  // working until the person answers the line above the mail.
  const removedElsewhere = useMemo(
    () => synced.accounts
      .filter((row) => row.state === "removed_elsewhere" && local.some((a) => sameAddress(a.email, row.address)))
      .map((row) => row.address),
    [synced, local],
  );
  const inOtherApplet = useMemo(
    () => synced.accounts.filter((row) => row.state === "elsewhere").map((row) => row.address),
    [synced],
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
      // The person connected it here: it is listed again in the shared list,
      // with the settings that just worked. (The pass itself runs when Add email closes.)
      void noteConnected(account.id, account.email).catch((err) => {
        console.warn("[@rightplace/email] account sync skipped:", err);
      });
      const { syncMailboxList, startSync, loadMailboxes } = useEmailStore.getState();
      void syncMailboxList(account.id).then(() => {
        startSync(account.id);
        loadMailboxes(account.id);
      }).catch(() => {});
    },
    [ctx, resourceId, adding, loadAccounts],
  );

  // Take the account's mail and sign-in off this computer. Throws when the
  // account was not removed. It runs while this Applet still lists the
  // address: the app refuses the removal for an Applet that lists no address,
  // and the account would then stay on the computer, only hidden.
  const removeLocal = useCallback(async (account: Account) => {
    const store = useEmailStore.getState();
    await store.stopSync(account.id).catch(() => {});
    await store.removeAccount(account.id);
    await loadAccounts().catch(() => {});
  }, [loadAccounts]);

  // The removal as it was before accounts travelled: asks once, then the
  // address leaves this Applet and the account leaves this computer.
  const removeHere = useCallback(async (account: Account) => {
    const ok = await confirm({
      title: `Remove ${account.email}?`,
      description: "Its mail is removed from this device. The mailbox on the server is not changed.",
      confirmLabel: "Remove",
      variant: "danger",
      kind: "email.remove-account",
    });
    if (!ok) return;
    setRemoveError(null);
    try {
      await removeLocal(account);
    } catch (err: any) {
      // Not removed: the address stays listed, so the account is not left here unseen.
      console.warn("[@rightplace/email] account removal failed:", err);
      setRemoveError({ address: account.email, message: err?.message || String(err) });
      return;
    }
    const next = await removeAddress(ctx, resourceId, account.email);
    setState({ kind: "ready", addresses: next });
    void runSync();
  }, [ctx, resourceId, confirm, removeLocal, runSync]);

  const removeFromApplet = useCallback(async (account: Account) => {
    // While the Applet syncs, the person says where it is removed. If that
    // cannot be read, nothing about other computers is assumed.
    const list = await readSyncedList().catch((err) => {
      console.warn("[@rightplace/email] account sync skipped:", err);
      return null;
    });
    if (!list?.syncOn) {
      await removeHere(account);
      return;
    }
    setRemoving({ account, facts: await removalFacts(account.id) });
  }, [removeHere]);

  const removeChosen = useCallback(async (choice: RemoveChoice) => {
    const account = removing?.account;
    if (!account) return;
    if (choice === "everywhere") {
      // First the mark the other computers see: if it fails, nothing else runs.
      await callEmail("setAccountListed", { address: account.email, listed: false });
    }
    // The account goes before the address leaves the list (see removeLocal). A
    // failure is thrown to the window, which shows it and stays open.
    await removeLocal(account);
    if (choice === "everywhere") {
      const next = await removeAddress(ctx, resourceId, account.email);
      setState({ kind: "ready", addresses: next });
    }
    // "This computer only": the address stays listed and shows as not connected.
    void runSync();
  }, [removing, ctx, resourceId, removeLocal, runSync]);

  const keepAccount = useCallback(async (address: string) => {
    await callEmail("setAccountListed", { address, listed: true });
    await runSync();
  }, [runSync]);

  const accountEdited = useCallback(async (accountId: number) => {
    await noteEdited(accountId).catch((err) => {
      console.warn("[@rightplace/email] account sync skipped:", err);
    });
  }, []);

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
    // A listed address that another computer connected comes with its settings.
    openAddEmail: (fixedAddress) => setAdding({
      fixedAddress: fixedAddress ?? null,
      prefill: fixedAddress
        ? synced.accounts.find((row) => row.listed && sameAddress(row.address, fixedAddress)) ?? null
        : null,
    }),
    switchMethod,
    reorderAccounts,
    removeFromApplet,
    missingAddresses,
    removedElsewhere,
    keepAccount,
    accountEdited,
  }), [switchMethod, reorderAccounts, removeFromApplet, missingAddresses, removedElsewhere, keepAccount, accountEdited, synced]);

  const modal = (
    <AddEmailModal
      open={adding !== null}
      onClose={() => {
        setAdding(null);
        // The pass that waited for the connect screen.
        void runSync();
      }}
      onConnected={onConnected}
      checkAddress={checkAddress}
      fixedAddress={adding?.fixedAddress ?? null}
      initialMethod={adding?.method ?? (adding?.prefill ? methodOf(adding.prefill.provider, adding.prefill.authMethod) : null)}
      prefill={adding?.method ? null : adding?.prefill ?? null}
    />
  );
  const removeDialog = (
    <RemoveAccountDialog
      account={removing?.account ?? null}
      facts={removing?.facts ?? null}
      onClose={() => setRemoving(null)}
      onRemove={removeChosen}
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
        <EmailOnboarding missingAddresses={missingAddresses} inOtherApplet={inOtherApplet} onAdd={actions.openAddEmail} />
      ) : (
        <div className="comp-email-applet__with-notices flex flex-col h-full w-full">
          {removeError && (
            <div
              className="comp-email-remove-failed shrink-0 flex items-center gap-3 px-3 py-2 border-b border-border/40 bg-red-500/10"
              role="alert"
            >
              <span className="comp-email-remove-failed__text flex-1 min-w-0">
                {removeError.address} was not removed from this computer: {removeError.message}
              </span>
              <button
                type="button"
                onClick={() => setRemoveError(null)}
                className="comp-email-remove-failed__dismiss shrink-0 px-3 py-1 rounded-md hover:bg-foreground/10"
              >
                Dismiss
              </button>
            </div>
          )}
          {removedElsewhere.map((address) => {
            const account = local.find((a) => sameAddress(a.email, address));
            if (!account) return null;
            return (
              <div
                key={address}
                className="comp-email-removed-elsewhere shrink-0 flex items-center gap-3 px-3 py-2 border-b border-border/40 bg-amber-500/10"
                role="status"
              >
                <span className="comp-email-removed-elsewhere__text flex-1 min-w-0">
                  {account.email} was removed from this Applet on another computer.
                </span>
                <button
                  type="button"
                  onClick={() => { void removeHere(account); }}
                  className="comp-email-removed-elsewhere__remove shrink-0 px-3 py-1 rounded-md hover:bg-foreground/10"
                >
                  Remove here
                </button>
                <button
                  type="button"
                  onClick={() => { void keepAccount(account.email).catch((err) => console.warn("[@rightplace/email] keep failed:", err)); }}
                  className="comp-email-removed-elsewhere__keep shrink-0 px-3 py-1 rounded-md bg-primary text-primary-foreground font-medium hover:opacity-90"
                >
                  Keep
                </button>
              </div>
            );
          })}
          <div className="comp-email-applet__mail flex-1 min-h-0">
            <BoundMailPage resourceId={resourceId} accountIds={accountIds} linked={linkedMail((ctx as { tabPath?: string }).tabPath)} />
          </div>
        </div>
      )}
      {modal}
      {removeDialog}
    </EmailAppletActionsContext.Provider>
  );
}

/** First screen of an Email Applet with no account on this device. */
function EmailOnboarding({
  missingAddresses,
  inOtherApplet,
  onAdd,
}: {
  missingAddresses: string[];
  /** Listed for this Applet on another computer, but held by another Email Applet here. */
  inOtherApplet: string[];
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
      {inOtherApplet.map((address) => (
        <p key={address} className="comp-email-onboarding__elsewhere opacity-70">
          {address} is in another Email Applet on this computer.
        </p>
      ))}
    </div>
  );
}

/**
 * A mail named by the tab's address (a row of RightPlace's search) is shown
 * when the page opens and when the address names another one. Opening the
 * page can still choose a mailbox (the inbox, on a first visit), and choosing
 * a mailbox clears what is shown, so the mail is shown once more when its
 * mailbox (or, for an address without one, the first mailbox) is in place. It is placed after the page: its effect runs
 * after the page's own.
 */
function OpenLinkedMail({ linked }: { linked: LinkedMail | null }) {
  const mailboxId = useAtomValue(selectedMailboxIdAtom);
  const open = useSetAtom(openLinkedMailAtom);
  const shown = useRef<{ messageId: number; settled: boolean } | null>(null);
  const messageId = linked?.messageId ?? null;
  const accountId = linked?.place?.accountId ?? null;
  const wantedMailbox = linked?.place?.mailboxId ?? null;
  useEffect(() => {
    if (messageId == null) return;
    if (shown.current?.messageId === messageId && shown.current.settled) return;
    const place = accountId != null && wantedMailbox != null ? { accountId, mailboxId: wantedMailbox } : null;
    // Settled in the run that finds the mailbox in place: the page's own effect cleared before this one.
    const settled = place ? mailboxId === wantedMailbox : mailboxId != null;
    const moved = shown.current?.messageId === messageId;
    open({ messageId, place });
    shown.current = { messageId, settled: settled || (moved && mailboxId != null) };
  }, [messageId, accountId, wantedMailbox, mailboxId, open]);
  return null;
}

function BoundMailPage({ resourceId, accountIds, linked }: { resourceId: string; accountIds: number[]; linked: LinkedMail | null }) {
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
        <OpenLinkedMail linked={linked} />
      </div>
    </Provider>
  );
}
