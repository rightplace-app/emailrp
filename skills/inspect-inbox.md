# Inspect the Inbox

List threads or messages, fetch a message body, check sync freshness, or force a sync — read-mostly inspection of a mailbox. Each Email Applet (an `email` Resource) holds one or more email accounts.

**Name the Email Applet in every call:** pass its `resourceId` (find it with `rightplace_list_resources` or `rprp resource ls`, type `email`). The methods that list and read mail refuse a call without one, and reach only that Applet's accounts: an id from another account is refused with `EMAIL_NOT_IN_ACCOUNT`. With one account, `accountId` can be left out; with several, name it, or name a mailbox, message or thread, which tells the account (`EMAIL_ACCOUNT_REQUIRED` otherwise). The examples below leave `resourceId` out for brevity.

## Resolve ids

1. **Account** — `@rightplace/email.listAccounts` with `{ resourceId }` → the Applet's accounts connected on this device, each `{ id, email, displayName, provider, authMethod, isActive }`.
2. **Mailboxes** — `@rightplace/email.listMailboxes` with `{ resourceId, accountId? }` → `{ id, role, name, unseenCount, totalMessages }`. The `id` is the **mailboxId**; `role:"inbox"` is the primary inbox.

## Check freshness / decide whether to resync

The app already syncs in the background even when unfocused (IMAP IDLE on the inbox + a scheduler every ~2 min when the email view is open, ~15 min otherwise). Before trusting a listing, check how stale it is:

- **`@rightplace/email.syncStatus`** (no params) → `{ pending, running, completed, total, runningMailbox, lastSyncedAt, mailboxes: [{ id, role, name, unseenCount, totalMessages, updatedAt }] }`.
  - `lastSyncedAt` = newest completed sync time. `mailboxes[].updatedAt` = per-folder freshness.

## Force a sync (pull latest now)

- **`@rightplace/email.syncMailbox`** with `{ mailboxId, jobType? }` — enqueues an immediate sync of ONE mailbox (e.g. the inbox) instead of waiting for the scheduler. `jobType` defaults to `incremental` (other values: `initial_recent`, `backfill`, `flags`, `body_fetch`). Returns `null`; poll `syncStatus` for completion (`running`/`pending` → 0).
- **`@rightplace/email.sync`** (no params) — syncs ALL syncable mailboxes of the account (inbox/sent/drafts/trash/archive), inbox first.

## List

- **Threads:** `@rightplace/email.list` with `{ mailboxId, category?, limit?, cursor? }` → `{ threads, nextCursor }`: thread summaries (subject / latest sender / date / unread / count), most recent first. For the next page pass the returned `nextCursor` as `cursor` (there is no `offset`). `category` is `person` | `notification` | `newsletter`. No `threadId`/`unreadOnly` param: for unread mail use `searchAdvanced` with `{ filter: { mailboxId, isUnread: true } }`.
- **Messages (flat):** `@rightplace/email.listMessages` with `{ mailboxId, limit?, offset?, threadId? }` → individual message rows (subject, from, date, `isSeen`, `hasAttachments`), newest first. Pass `threadId` to walk one thread chronologically.

Don't dump bodies in a listing — surface metadata only.

## Fetch a message

1. **Headers/metadata:** `@rightplace/email.get` with `{ messageId }` → subject, from/to/cc, dates, flags, `hasAttachments`, snippet. **No body.**
2. **Body (cached):** `@rightplace/email.getBody` with `{ messageId }` → `{ bodyText, bodyHtml, rawHeaders }`. Prefer `bodyText`. Returns the **cached** body — empty/null if not fetched yet.
3. **Body (on demand):** if `getBody` is empty, call `@rightplace/email.fetchBody` with `{ messageId }` (mailboxId/uid optional, default 0 → host resolves) — it pulls the body from IMAP and caches it, but returns the message row (`bodyFetched: true`), not the text. Then call `getBody` again for `bodyText`. Reading a body this way does not mark the message read on the server.
4. **Whole conversation:** `@rightplace/email.getThread` with `{ threadId }` → the thread + its messages in order.
5. **Attachments:** `hasAttachments` flags presence; payloads can be large — confirm before fetching.

## Act on mail (triage)

- **Search:** see the `find-email` skill: `search` (words), `searchAdvanced` (sender, recipient, subject, dates, unread, starred, attachments) and `searchServer` (the mail server, Gmail syntax).
- **Mark read / star:** `@rightplace/email.setFlags` with `{ input: { messageIds:[…], mailboxId, isSeen?, isFlagged?, isAnswered? } }` — omit a flag to leave it unchanged. Write-tier.
- **Archive:** `@rightplace/email.archiveMessages` with `{ messageIds:[…], mailboxId }` — moves to the Archive folder, or for Gmail removes the Inbox label (the mail stays in All Mail). Prefer it to `move` for archiving. Write-tier.
- **Move:** `@rightplace/email.move` with `{ input: { messageIds:[…], fromMailboxId, toMailboxId } }` (resolve folder ids via listMailboxes). Write-tier.
- **Attachments (metadata):** `@rightplace/email.getAttachments` with `{ messageId }` → `{ id, filename, mimeType, size }[]` (no bytes).
- **Contacts:** `@rightplace/email.listContacts` with `{ query?, limit?, offset? }` → addressbook, most-frequent first; page with `limit` up to 200.
- **Drafts:** `@rightplace/email.saveDraft` `{ input: { to?, subject?, bodyText?/bodyHtml?, draftId? (to update) } }` → persist; `@rightplace/email.listDrafts` `{ accountId }` → list; `@rightplace/email.deleteDraft` `{ draftId }` → remove. Pass a draft's `draftId` to `send` to deliver. Always confirm before `send`.
- **Delete (destructive):** `@rightplace/email.deleteMessages` `{ messageIds:[…], mailboxId }` — deletes for good, on the mail server too; nothing stays in Trash. Confirm with the user first. To put mail in Trash, use `move` with the Trash mailbox.

## Constraints

- IMAP/SMTP credentials never appear in any response; they live in the host vault.
- Read-only and safe to call freely: the listing, fetch and search methods (`fetchBody` and `searchServer` only download into the local cache). Change mail and need the user's intent: `setFlags`, `archiveMessages`, `move`, tags, drafts, `deleteMessages` (confirm first), `send` (confirm first).
- Listings read the **local cache** — if `syncStatus.lastSyncedAt` is old or the user expects brand-new mail, call `syncMailbox` first, poll `syncStatus`, then re-list.
