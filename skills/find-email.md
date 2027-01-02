# Find Email

Pass the Email Applet's `resourceId` in every call; the examples leave it out.

**Start with `findMail`.** One call searches every account on this computer and asks the mail server by itself when nothing is found here. `read: 3` returns the text of the first 3 with it, in `read[]`: often the whole job.

```sh
rprp call @rightplace/email.findMail --resource <resourceId> --args '{"from":"acme","words":"receipt","after":"2025-01-01","before":"2026-01-01","read":3}'
```

For a mail or a code that has **just arrived** use `findNewMail` (skill `inspect-inbox`).

## What the user says, and what to send

| The user says | Send |
|---|---|
| "the invoice from last year" | `words: "invoice"`, `after`, `before` |
| "what Anna wrote about the contract" | `from: "anna"`, `words: "contract"` |
| "what I sent to Sam" | `to: "sam"`, `mailbox: "sent"` |
| "mails with attachments from Acme" | `from: "acme"`, `hasAttachment: true` |
| "my starred mail" | `starred: true` |
| "it must have gone to spam" | `mailbox: "spam"` |

- All conditions must hold. `from`, `to` and `subject` match any part of the text; `words` match whole words as written (English also other forms of the word: `invoices` finds `invoice`), with no typo tolerance.
- **Use few words.** Nothing found: drop a word, try the other language (`영수증`, `receipt`, `invoice`), the company's domain in place of its name, or `subject` in place of `words`. Then `server: "always"`; Gmail also finds related word forms.
- `more: true`: there are more; narrow it, or pass the last `date` as `before`.
- `errors[]`: an account that could not be searched, or has no such mailbox. Say so. Gmail's server search does not reach Trash and Spam: there only the mail on this computer is searched.
- `date` is UTC.

The right ones are not among those read: `readMessages` `{ messageIds: [...] }`, or `{ threadId }` for the whole conversation. Report subject, sender and date, and say it when several fit: do not pick one silently.

## Special searches

- **About one sender:** `getSender` `{ mailboxId, address }`: names used, how many came and went, first and last date.
- **Gmail's own syntax** (`OR`, `-word`, `"exact phrase"`, `filename:pdf`, `larger:5M`): `searchServer` `{ query, accountId? }`.
- **A mailbox as a table**, with sorting, a total, tags and the user's own columns: `listTable` `{ mailbox?, filters?, sort?, search?, limit?, offset? }`.
  - `filters`: `[{ columnId, value }]`: `from`, `to`, `cc`, `subject` (part of the text); `date` (`2026-12-01~2026-12-31`); `messages` (`gte:5`); `status` (`Unread` | `Read`); `pinned` (`Pinned` | `Not pinned`); `attachments` (`With attachment` | `No attachment`); `tags` (`name|name`).
  - The user's columns: `listTableColumns` gives their ids; filter and sort by the id, values are in `values[id]`. Set one with `setTableValue` `{ threadId, columnId, value }`, add one with `saveTableColumn`. `deleteTableColumn` deletes every value in it; RightPlace asks the person first (`approval_required`). None of these changes mail.

## Other mail skills

| For | Skill |
|---|---|
| A code or link that just arrived; today's mail; open, mark, move a mail | `inspect-inbox` |
| Summaries; what waits for an answer; what was agreed | `mail-digest` |
| Write a mail, a reply, a forward | `compose-email` |
| Send a draft the user agreed to | `send-via-smtp` |
| Open, compare, save attached files | `mail-attachments` |
| Archive, bin, tag, mark many mails; unsubscribe; undo | `mail-cleanup` |
| Tasks, tables and documents out of mail, and back | `mail-to-work` |
| Mail does not arrive or go out; is it genuine? | `mail-trouble` |

Read one with `rprp applet skill --applet @rightplace/email --skill <name>`.
