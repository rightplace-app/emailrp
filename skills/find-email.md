# Find Email

Find messages in an Email Applet's accounts: by words, by sender, recipient, subject, date, read state, star or attachment, or on the mail server itself. Every method here only reads (or downloads into the local cache); none changes mail. Ids come from `listAccounts` / `listMailboxes` (see `inspect-inbox`). With one account in the Applet, `accountId` can be left out; with several, name it.

## Pick the method

| The request | Method |
|---|---|
| Words in the subject, body or participants ("the invoice from last year") | `@rightplace/email.search` |
| Sender, recipient, subject part, date range, unread, starred, with attachments, or words plus any of these | `@rightplace/email.searchAdvanced` |
| Nothing found locally, mail older than what is synced, or Gmail's own search syntax | `@rightplace/email.searchServer` |

All three return message rows (`id`, `threadId`, `subject`, `fromAddress`, `fromName`, `date`, `snippet`, `hasAttachments`, `isSeen`, ...). Read a hit with `getBody` (then `fetchBody` + `getBody` when the body is not cached), or the whole conversation with `getThread`.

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

## `searchServer`: the mail server

`{ mailboxId, query, limit? }`. Asks the server, saves the matches into the local cache and returns them newest first. Slower than the local searches (seconds) and needs the network.

- Gmail accounts search All Mail with Gmail's own syntax: `from:acme has:attachment after:2026/12/01`, `"exact phrase"`, `OR`, `-word`. Gmail also matches word variants the local index misses.
- Other providers search the given mailbox's subject and text.
- Use it when a local search finds nothing and the user expects the mail exists: the local cache may not hold it yet.

## Reporting

Show the user the subject, sender, date and snippet of each hit, not whole bodies. Say which method found them, and when a local search found nothing, say so before trying `searchServer`.
