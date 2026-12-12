// Account ↔ Email Applet binding upkeep (one-account-per-applet design 3.5).
//
// An account belongs to the Email Applet whose config names its address. Accounts that
// no Email Applet names are removed (account row, mail data, credentials).
// This runs when an Email Applet starts and when one is deleted, which also
// covers a delete made while this Applet's frontend was not loaded.
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { useEmailStore } from "../stores/emailStore";

// A connect creates the account before it is bound to its Applet. While any
// connect screen is open, the reconcile does nothing, so it never removes an
// account that is about to be bound.
let connectsInFlight = 0;
export function beginConnect(): void {
  connectsInFlight += 1;
}
export function endConnect(): void {
  connectsInFlight = Math.max(0, connectsInFlight - 1);
}

let running: Promise<void> | null = null;

export function reconcileAccounts(ctx: AppletCtx): Promise<void> {
  if (!running) {
    running = reconcileOnce(ctx).finally(() => {
      running = null;
    });
  }
  return running;
}

async function reconcileOnce(ctx: AppletCtx): Promise<void> {
  if (connectsInFlight > 0) return;
  const resources = ctx.sdk.resources;
  const resource = ctx.sdk.resource;
  if (!resources || !resource) return;

  // Any failure to read a Resource stops the reconcile: never remove an
  // account on incomplete information.
  const emailResources = await resources.listByType("email");
  const bound = new Set<string>();
  for (const r of emailResources) {
    const config = await resource.getConfig<Record<string, unknown>>(r.id);
    const address = config?.emailAddress;
    if (typeof address === "string" && address.trim()) bound.add(address.trim().toLowerCase());
  }

  const store = useEmailStore.getState();
  await store.loadAccounts();
  if (connectsInFlight > 0) return;
  for (const account of useEmailStore.getState().accounts) {
    if (bound.has(account.email.trim().toLowerCase())) continue;
    await store.stopSync(account.id).catch(() => {});
    await store.removeAccount(account.id);
  }
}

/** Subscribe the reconcile to Email Resource deletion, once per Applet load. */
let deleteSubscribed = false;
export async function subscribeResourceDelete(ctx: AppletCtx): Promise<void> {
  const lifecycle = ctx.sdk.lifecycle;
  if (!lifecycle || deleteSubscribed) return;
  deleteSubscribed = true;
  await lifecycle.onResourceDelete(async () => {
    await reconcileAccounts(ctx).catch((err) => {
      console.warn("[@rightplace/email] account reconcile after delete failed:", err);
    });
  });
}

/** Does another Email Applet already name `address`? */
export async function addressBoundElsewhere(
  ctx: AppletCtx,
  resourceId: string,
  address: string,
): Promise<boolean> {
  const resources = ctx.sdk.resources;
  const resource = ctx.sdk.resource;
  if (!resources || !resource) return false;
  const want = address.trim().toLowerCase();
  for (const r of await resources.listByType("email")) {
    if (r.id === resourceId) continue;
    const config = await resource.getConfig<Record<string, unknown>>(r.id);
    const other = config?.emailAddress;
    if (typeof other === "string" && other.trim().toLowerCase() === want) return true;
  }
  return false;
}
