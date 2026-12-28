# Find Email

**A mail or a code that has just arrived** ("get me the RunPod code"): one call, `@rightplace/email.findNewMail` `{ from: "runpod" }`. It asks the mail server in every account and returns the newest matches with the text of the newest one; no ids needed. An empty answer means it is not there yet: wait 15 seconds, call again. The rest of this page is for older mail.

Find messages in an Email Applet's accounts: by words, by sender, recipient, subject, date, read state, star or attachment, or on the mail server itself. The methods here read (or download into the local cache), except the ones that change the user's table columns; none changes mail. Ids come from `listAccounts` / `listMailboxes` (see `inspect-inbox`). Pass the Email Applet's `resourceId` in every call; the examples leave it out for brevity. With one account in the Applet, `accountId` can be left out; with several, name it or a `mailboxId` (`EMAIL_ACCOUNT_REQUIRED` lists them). `searchServer` and `listTable` use the inbox when no `mailboxId` or `mailbox` (`"sent"`, `"spam"`, a name) is given.

## Pick the method

| The request | Method |
|---|---|
| Mail that has just arrived, a verification code, a sign-in link | `@rightplace/email.findNewMail` |
| Words in the subject, body or participants ("the invoice from last year") | `@rightplace/email.search` |
| Sender, recipient, subject part, date range, unread, starred, with attachments, or words plus any of these | `@rightplace/email.searchAdvanced` |
| A mailbox as a table: the filters above plus sorting, a total, tags, and the columns the user added themselves | `@rightplace/email.listTable` |
| Nothing found locally, mail older than what is synced, or Gmail's own search syntax | `@rightplace/email.searchServer` |

`search`, `searchAdvanced` and `searchServer` return message rows (`id`, `threadId`, `subject`, `fromAddress`, `fromName`, `date`, `snippet`, `hasAttachments`, `isSeen`, ...). Read a hit with `getBody` (then `fetchBody` + `getBody` when the body is not cached), or the whole conversation with `getThread`.

## `search`: words

`{ query, mailboxId?, limit? }` (limit up to 200, default 50). Omit `mailboxId` to search the whole account.

- Each whitespace-separated word is matched literally, and every word must appear. No operators: `OR`, `-word`, `"phrase"`, `field:` and `*` are plain text.
- Punctuation stays in the word: `e-mail`, `15FIT-157037` work.
- English words match their stem (`invoices` finds `invoice`). There is no typo tolerance and no part-of-word match: `invoise` and `wiz` find nothing for "invoice" and "Wizz". Korean words match only as written between spaces.
- Results are best match first, not newest first. Sort by `date` yourself when the user wants the latest.

## `searchAdvanced`: filters

`{ filter: { mailboxId?, textQuery?, from?, to?, subject?, after?, before?, isUnread?, isStarred?, hasAttachment?, limit? } }`. All given conditions must hold; results are newest first.

- `from`, `to`, `subject` match any part, case-insensitive: `from: "acme"` finds `billing@acme.com` and "ACME Support". This is the way to find a sender when you know only part of the name or address.
- `after` / `before` take an ISO date or date-time (`"2026-12-01"`, `"2026-12-14T00:00:00Z"`) and compare with the message date.
- `textQuery` works like `search` (literal words, all required).
- `isUnread: true` with the inbox's `mailboxId` lists unread inbox mail. Without `mailboxId`, Gmail messages appear once even though they sit in several folders.

Examples:

- Unread mail in the inbox: `{ filter: { mailboxId: 12, isUnread: true } }`
- What Acme sent this month with attachments: `{ filter: { from: "acme", after: "2026-12-01", hasAttachment: true } }`
- Starred mail about the contract: `{ filter: { isStarred: true, textQuery: "contract" } }`

## `listTable`: the table view, and the user's own columns

`{ resourceId, mailboxId? or mailbox?, filters?, sort?, search?, limit?, offset? }` → `{ threads, total }`, one row per conversation. Filters and sort cover the whole mailbox. Call it for the Email Applet (`resourceId`): the user's columns belong to it.

- `filters`: `[{ columnId, value }]`, all required. Built-in columns: `from`, `to`, `cc`, `bcc`, `subject` (part of the text); `date` (`2026-12-01~2026-12-31`); `messages` (`gte:5`); `status` (`Unread` | `Read`); `pinned` (`Pinned` | `Not pinned`); `attachments` (`With attachment` | `No attachment`); `category` (`People|Notifications|Newsletters`); `tags` (`name|name`).
- The user's columns: `@rightplace/email.listTableColumns` `{ resourceId }` → `[{ id, name, type, options }]`. Filter and sort by the `id`; a row's values are in `values[id]`.
- Change them: `saveTableColumn` (no `id` adds one; type text, textarea, number, date, datetime, color, select, boolean), `setTableValue` `{ resourceId, threadId, columnId, value }` (null clears), `deleteTableColumn` (deletes every value in it: confirm first). None of these changes mail.

- About one sender: `@rightplace/email.getSender` `{ resourceId, mailboxId, address }` → names used, `received` / `sent` counts, first and last date, recent conversations.

Example, mark a conversation as waiting: find the column named "Stage" with `listTableColumns`, then `setTableValue` with its `id` and `"Waiting"`.

## `searchServer`: the mail server

`{ query, accountId?, mailboxId? or mailbox?, limit? }`, for example `{ accountId: 5, query: "from:acme" }`. Asks the server, saves the matches into the local cache and returns them newest first. Slower than the local searches (seconds) and needs the network.

- Gmail accounts search All Mail with Gmail's own syntax: `from:acme has:attachment after:2026/12/01`, `"exact phrase"`, `OR`, `-word`. Gmail also matches word variants the local index misses.
- Other providers search the given mailbox's subject and text.
- Use it when a local search finds nothing and the user expects the mail exists: the local cache may not hold it yet.

## Reporting

Show the user the subject, sender, date and snippet of each hit, not whole bodies. Say which method found them, and when a local search found nothing, say so before trying `searchServer`.
