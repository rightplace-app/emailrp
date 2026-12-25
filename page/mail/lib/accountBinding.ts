// Account ↔ Email Applet binding upkeep (owner, 2026-12-16: one Email Applet
// holds several email accounts).
//
// An Email Applet's config lists the addresses of its accounts
// (`{ emailAddresses: string[] }`). The address is the key because Resource
// config travels between devices while account ids are local to each device's
// mail.db. An address belongs to at most one Email Applet. Accounts that no
// Email Applet lists are removed (account row, mail data, credentials). The
// reconcile runs when an Email Applet starts and when one is deleted, which
// also covers a delete made while this Applet's frontend was not loaded.
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { useEmailStore } from "../stores/emailStore";
import { callEmail } from "./emailMethods";

// A connect creates the account before it is listed in its Applet. While any
// connect screen is open, the reconcile does nothing, so it never removes an
// account that is about to be listed.
let connectsInFlight = 0;
export function beginConnect(): void {
  connectsInFlight += 1;
}
export function endConnect(): void {
  connectsInFlight = Math.max(0, connectsInFlight - 1);
}
/** A connect screen is open (the account sync waits for it, as the reconcile does). */
export function connectInFlight(): boolean {
  return connectsInFlight > 0;
}

export function sameAddress(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** The addresses an Email Applet config lists, trimmed, without repeats. */
export function configAddresses(config: Record<string, unknown> | null | undefined): string[] {
  const raw = config?.emailAddresses;
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) {
    if (typeof v !== "string" || !v.trim()) continue;
    if (!out.some((a) => sameAddress(a, v))) out.push(v.trim());
  }
  return out;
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
    for (const address of configAddresses(config)) bound.add(address.toLowerCase());
  }

  const store = useEmailStore.getState();
  const accounts = await callEmail<{ id: number; email: string }[]>("listDeviceAccounts");
  if (connectsInFlight > 0) return;
  for (const account of accounts) {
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

/** Does another Email Applet already list `address`? */
export async function addressBoundElsewhere(
  ctx: AppletCtx,
  resourceId: string,
  address: string,
): Promise<boolean> {
  const resources = ctx.sdk.resources;
  const resource = ctx.sdk.resource;
  if (!resources || !resource) return false;
  for (const r of await resources.listByType("email")) {
    if (r.id === resourceId) continue;
    const config = await resource.getConfig<Record<string, unknown>>(r.id);
    if (configAddresses(config).some((a) => sameAddress(a, address))) return true;
  }
  return false;
}

/** Change this Applet's address list with a revision check (lost updates are refused). */
async function updateAddresses(
  ctx: AppletCtx,
  resourceId: string,
  change: (current: string[]) => string[],
): Promise<string[]> {
  const resource = ctx.sdk.resource;
  if (!resource) throw new Error("This Email Applet has no Resource.");
  const { config, revision } = await resource.getConfigWithRevision<Record<string, unknown>>(resourceId);
  const next = change(configAddresses(config));
  await resource.compareAndSetConfig(resourceId, revision, { emailAddresses: next });
  return next;
}

/** List `address` in this Applet. */
export function addAddress(ctx: AppletCtx, resourceId: string, address: string): Promise<string[]> {
  return updateAddresses(ctx, resourceId, (current) =>
    current.some((a) => sameAddress(a, address)) ? current : [...current, address.trim()],
  );
}

/** Put this Applet's addresses in `ordered` order (the sidebar's account order). */
export function reorderAddresses(ctx: AppletCtx, resourceId: string, ordered: string[]): Promise<string[]> {
  return updateAddresses(ctx, resourceId, (current) => {
    const rank = (a: string) => {
      const i = ordered.findIndex((o) => sameAddress(o, a));
      return i < 0 ? Number.MAX_SAFE_INTEGER : i;
    };
    return [...current].sort((a, b) => rank(a) - rank(b));
  });
}

/** Take `address` out of this Applet. */
export function removeAddress(ctx: AppletCtx, resourceId: string, address: string): Promise<string[]> {
  return updateAddresses(ctx, resourceId, (current) => current.filter((a) => !sameAddress(a, address)));
}
