// "Copy context": hands an email account, a mailbox or an email to the user's
// agent as a short rpid (`ctx.sdk.contextIds`), read with `rprp context`.
// Modelled on the Task Applet's `compat/copyContext.ts`. Copying the same item
// again answers the same rpid (`reuse`): the match is on kind, text and
// references, so `text` holds only ids and fixed addresses, never a subject or
// a display name (a renamed folder or edited name stays the same item).
//
// The ids are this device's mail.db ids; the account address and the mailbox
// path are given too, so an agent on another device of the account can find
// the same item with `listAccounts` / `listMailboxes`.
import { emailCtx } from "./host";

const TTL_SECONDS = 30 * 86_400;
const APPLET = "@rightplace/email";

export interface ContextRequest {
  kind: string;
  title: string;
  refs: { type: string; id: string; resourceId?: string; projectId?: string; label?: string }[];
  text: string;
  ttlSeconds: number;
  reuse: boolean;
}

function scope(): { resourceId: string; projectId?: string } {
  const ctx = emailCtx();
  return { resourceId: ctx.resourceId ?? "", ...(ctx.projectId ? { projectId: ctx.projectId } : {}) };
}

function run(verb: string, resourceId: string, args: Record<string, unknown> = {}): string {
  return `rprp execute --id ${APPLET}.${verb} --args '${JSON.stringify({ resourceId, ...args })}'`;
}

function request(kind: string, type: string, id: string, title: string, text: string[]): ContextRequest {
  const { resourceId, projectId } = scope();
  return {
    kind,
    title: title.slice(0, 100),
    refs: [
      { type, id, resourceId, label: title.slice(0, 200) },
      { type: "resource", id: resourceId, ...(projectId ? { projectId } : {}) },
    ],
    text: text.join("\n"),
    ttlSeconds: TTL_SECONDS,
    reuse: true,
  };
}

export function accountContext(account: { id: number; email: string; displayName?: string | null }): ContextRequest {
  const { resourceId } = scope();
  return request("email.account", "email.account", String(account.id), account.email, [
    `An email account in a RightPlace Email Applet: ${account.email} (accountId ${account.id} on the device that copied this).`,
    `Its accounts: ${run("listAccounts", resourceId)} (find ${account.email}; on another device its accountId may differ).`,
    `Its mailboxes: ${run("listMailboxes", resourceId, { accountId: account.id })}`,
    `Threads of a mailbox: ${run("list", resourceId, { mailboxId: "<mailboxId>", limit: 50 })}; search: ${run("search", resourceId, { accountId: account.id, query: "<text>" })}`,
    "Read only unless asked; sending or moving mail needs the user's word. Skill inspect-inbox.",
  ]);
}

export function mailboxContext(
  account: { id: number; email: string },
  mailbox: { id: number; path: string; role?: string | null },
  displayName: string,
): ContextRequest {
  const { resourceId } = scope();
  return request("email.mailbox", "email.mailbox", String(mailbox.id), `${displayName} (${account.email})`, [
    `A mailbox of the email account ${account.email} in a RightPlace Email Applet: path "${mailbox.path}"${mailbox.role ? `, role ${mailbox.role}` : ""} (mailboxId ${mailbox.id}, accountId ${account.id} on the device that copied this).`,
    `Its threads, newest first: ${run("list", resourceId, { mailboxId: mailbox.id, limit: 50 })} (pass the answer's cursor for more).`,
    `Its messages as flat rows: ${run("listMessages", resourceId, { mailboxId: mailbox.id, limit: 50 })}`,
    `Fresh from the server first: ${run("syncMailbox", resourceId, { mailboxId: mailbox.id })}`,
    `On another device, find it by its path in ${run("listMailboxes", resourceId, { accountId: account.id })}.`,
    "Read only unless asked; sending or moving mail needs the user's word. Skill inspect-inbox.",
  ]);
}

export function threadContext(thread: { id: number; mailboxId?: number | null }, subject: string): ContextRequest {
  const { resourceId } = scope();
  return request("email.thread", "email.thread", String(thread.id), subject || "(no subject)", [
    `An email conversation in a RightPlace Email Applet (threadId ${thread.id}${thread.mailboxId != null ? `, mailboxId ${thread.mailboxId}` : ""}, ids of the device that copied this).`,
    `The thread and its messages: ${run("getThread", resourceId, { threadId: thread.id })}`,
    `A message's body: ${run("getBody", resourceId, { messageId: "<messageId>" })}; if it is not downloaded yet: ${run("fetchBody", resourceId, { messageId: "<messageId>" })}`,
    "Read only unless asked; replying, sending or moving mail needs the user's word. Skill inspect-inbox.",
  ]);
}

export function messageContext(msg: { id: number; threadId?: number | null }, subject: string): ContextRequest {
  const { resourceId } = scope();
  return request("email.message", "email.message", String(msg.id), subject || "(no subject)", [
    `An email in a RightPlace Email Applet (messageId ${msg.id}${msg.threadId != null ? `, threadId ${msg.threadId}` : ""}, ids of the device that copied this).`,
    `Its headers: ${run("get", resourceId, { messageId: msg.id })}`,
    `Its body: ${run("getBody", resourceId, { messageId: msg.id })}; if it is not downloaded yet: ${run("fetchBody", resourceId, { messageId: msg.id })}`,
    ...(msg.threadId != null ? [`Its conversation: ${run("getThread", resourceId, { threadId: msg.threadId })}`] : []),
    "Read only unless asked; replying, sending or moving mail needs the user's word. Skill inspect-inbox.",
  ]);
}

/** What goes on the clipboard: the Task Applet's line, readable inside a sentence. */
export const contextLine = (name: string, rpid: string) => `“${name}” (${rpid}, read it with \`rprp context ${rpid}\`)`;

/** The same facts without an rpid, for a host that cannot make one. */
export const contextText = (input: ContextRequest) => `“${input.title}”\n${input.text}`;

/** Make the rpid and write the line; returns the rpid, or null when the host made none. */
export async function copyContext(input: ContextRequest): Promise<string | null> {
  const sdk = emailCtx().sdk as unknown as {
    contextIds?: { create(i: ContextRequest): Promise<{ rpid: string }> };
    clipboard?: { write(text: string): Promise<void> };
  };
  const made = await sdk.contextIds?.create(input).catch(() => null);
  const rpid = made?.rpid ?? null;
  if (!sdk.clipboard) throw new Error("This host has no clipboard for Applets.");
  await sdk.clipboard.write(rpid ? contextLine(input.title, rpid) : contextText(input));
  return rpid;
}

/** The `data-rp-context` attribute of a row: the same request as its "Copy context", so dragging
 *  the row onto Agent Chat (or any context drop target) gives the same rpid. */
export function contextAttr(req: ContextRequest): { "data-rp-context": string } {
  const { kind, title, refs, text, ttlSeconds } = req;
  return { "data-rp-context": JSON.stringify({ kind, title, refs, text, ttlSeconds }) };
}
