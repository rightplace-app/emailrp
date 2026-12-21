// The Email page's way to Core. Email is a developer-key Applet in the lowest
// class (owner decision 2026-12-11): its page reaches Core only through its own
// methods (which call the `mail.*` op rows) and the SDK. `invoke` keeps the
// shape of the Tauri call the copied Core UI code used, so those files stay as
// they were; each command maps to the method that runs it.
import type { AppletCtx } from "@rightplace/applet-sdk/v2";

let current: AppletCtx | null = null;

/** Set at mount; each mounted page is its own document (iframe tier). */
export function setEmailCtx(ctx: AppletCtx): void {
  current = ctx;
}

export function emailCtx(): AppletCtx {
  if (!current) throw new Error("The Email page is not mounted.");
  return current;
}

const APPLET = "@rightplace/email";

// The settings page belongs to no Email Applet, and a method that touches mail
// runs for one: there, a call that names an account goes to the Email Applet
// that lists its address.
let accountOwners: Promise<Map<number, string>> | null = null;

async function readAccountOwners(ctx: AppletCtx): Promise<Map<number, string>> {
  const { resources, resource } = ctx.sdk;
  const owners = new Map<number, string>();
  if (!resources || !resource) return owners;
  const accounts = await callMethod<{ id: number; email: string }[]>("listDeviceAccounts");
  for (const { id } of await resources.listByType("email")) {
    const config = await resource.getConfig<{ emailAddresses?: unknown }>(id);
    const listed = Array.isArray(config?.emailAddresses) ? config.emailAddresses : [];
    const addresses = listed.map((a) => String(a).trim().toLowerCase());
    for (const account of accounts) {
      if (addresses.includes(account.email.trim().toLowerCase())) owners.set(account.id, id);
    }
  }
  return owners;
}

async function withOwner(ctx: AppletCtx, params: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (ctx.resourceId || params.resourceId) return params;
  const input = params.input as { accountId?: unknown } | undefined;
  const accountId = params.accountId ?? input?.accountId;
  if (typeof accountId !== "number") return params;
  accountOwners ??= readAccountOwners(ctx).catch((err) => {
    accountOwners = null;
    throw err;
  });
  let owner = (await accountOwners).get(accountId);
  if (!owner) {
    // Connected since the last look.
    accountOwners = null;
    owner = (await readAccountOwners(ctx)).get(accountId);
  }
  return owner ? { ...params, resourceId: owner } : params;
}

/** Call one of the Email Applet's own methods. */
export async function callMethod<T>(verb: string, given: Record<string, unknown> = {}): Promise<T> {
  const params = await withOwner(emailCtx(), given);
  const methods = emailCtx().methods as unknown as Record<string, (p: unknown) => Promise<unknown>>;
  return methods[`${APPLET}.${verb}`](params) as Promise<T>;
}

/** Email command → the Email method that runs it. */
const COMMAND_METHOD: Readonly<Record<string, string>> = {
  email_add_account: "addAccount",
  email_update_account: "updateAccount",
  email_remove_account: "removeAccount",
  email_google_oauth_connect: "connectGoogle",
  email_test_connection: "testConnection",
  email_test_connection_raw: "testConnectionRaw",
  email_get_conn_profiles: "connProfiles",
  email_start_services: "startServices",
  email_start_sync: "sync",
  email_stop_sync: "stopSync",
  email_sync_mailbox_list: "syncMailboxList",
  email_sync_status: "syncStatus",
  email_set_view_active: "setViewActive",
  email_set_sync_paused: "setSyncPaused",
  email_fetch_body: "fetchBody",
  email_set_flags: "setFlags",
  email_move_messages: "move",
  email_archive_messages: "archiveMessages",
  email_delete_messages: "deleteMessages",
  email_search_advanced: "searchAdvanced",
  email_stage_attachments_for_drag: "stageAttachmentsForDrag",
  email_save_draft: "saveDraft",
  email_delete_draft: "deleteDraft",
  email_remove_draft_attachment: "removeDraftAttachment",
  email_send: "send",
  email_list_signatures: "listSignatures",
  email_get_account_signatures: "accountSignatures",
  email_assign_signature: "assignSignature",
  email_create_signature: "createSignature",
  email_update_signature: "updateSignature",
  email_delete_signature: "deleteSignature",
  email_list_views: "listViews",
  email_save_view: "saveView",
  email_delete_view: "deleteView",
  email_list_tags: "listTags",
  email_get_overview: "getOverview",
  email_get_timeseries: "getTimeseries",
  // Core shows the dialogs itself; the page names no path.
  email_save_attachment_to_disk: "saveAttachment",
  email_add_draft_attachment: "addDraftAttachment",
};

/** The Tauri `listen` the copied code used: a Core event the page's scope covers. */
export async function listen<T>(name: string, cb: (event: { payload: T }) => void): Promise<() => void> {
  const events = emailCtx().sdk.events;
  if (!events?.listen) return () => {};
  return events.listen(name, (payload: unknown) => cb({ payload: payload as T }));
}

/** The Tauri `invoke` the copied code used, routed through the Email methods and the SDK. */
export async function invoke<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  const verb = COMMAND_METHOD[cmd];
  if (verb) return callMethod<T>(verb, args);
  const ctx = emailCtx();
  switch (cmd) {
    // Core opens the mail store with the session; nothing to do here.
    case "email_open_db":
      return true as T;
    case "email_close_db":
      return null as T;
    // Project Email was retired; it has no search.
    case "email_search_project_email":
      return [] as T;
    case "cmd_page_open_external":
      await ctx.sdk.openExternal?.(String(args.url ?? ""));
      return null as T;
    case "cmd_method_invoke_devtool": {
      const methods = ctx.methods as unknown as Record<string, (p: unknown) => Promise<unknown>>;
      return methods[String(args.name)](args.params ?? {}) as Promise<T>;
    }
    // Avatars: no lookup from the lowest class; the initials show.
    case "cmd_fetch_gravatar":
      return null as T;
    case "cmd_remote_media_acquire": {
      const media = ctx.sdk.remoteMedia;
      if (!media) return { status: "failed", error_code: "UNAVAILABLE" } as T;
      const r = await media.acquire(String(args.resourceId ?? ""), String(args.url ?? ""));
      return (r.status === "ok"
        ? { status: "ok", local_url: r.localUrl }
        : { status: "failed", error_code: r.errorCode }) as T;
    }
    default:
      throw new Error(`${cmd} is not available to the Email Applet`);
  }
}
