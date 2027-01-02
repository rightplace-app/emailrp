# Write an Email

Write a mail, a reply or a forward as a draft, show it, send it when the user agrees. Pass the Email Applet's `resourceId` in every call; the examples leave it out.

## One call writes the draft

```sh
rprp call @rightplace/email.prepareDraft --resource <resourceId> --args @draft.json
```

| Case | `draft.json` |
|---|---|
| New mail | `{ "accountId": 5, "to": ["sam@acme.com"], "subject": "Delay", "text": "Hi Sam,\n\n..." }` |
| Reply | `{ "mode": "reply", "messageId": 1234, "text": "..." }` |
| Reply to all | `{ "mode": "replyAll", "messageId": 1234, "text": "..." }` |
| Forward | `{ "mode": "forward", "messageId": 1234, "to": ["ann@acme.com"], "text": "..." }` |

- A reply gets its recipient, `Re:`, the quoted mail and the signature by itself; a forward takes the mail and its attachments along. `text` holds only what the user writes: no quote, no signature.
- `accountId` is needed only for a new mail when the Applet has several accounts. Ask which address to send from when the user has not said and it is not plain from the context.
- `attachments`: `[{ "messageId": 1200, "name": "contract" }]` attaches a file from another mail of this Applet. `files`: `[{ "name": "report.pdf", "contentBase64": "..." }]` attaches any other file. `EMAIL_FILES_NOT_SUPPORTED`: this version of RightPlace cannot; the user adds the file in the app (`openCompose`).
- Changes: call again with the same fields and `draftId`; the draft is rewritten and keeps its attachments.

## Before you write

1. **Read the conversation** (`readMessages` `{ threadId }`): answer every question in it, in its language and tone.
2. **Find the address** when the user gives a name: `findMail` `{ from: "sam" }`, `listContacts` `{ accountId, query: "sam" }`. Two people fit: ask. Never guess an address.
3. **Write as the user.** For their style read two or three mails they sent to the same person (`findMail` `{ to: "sam", mailbox: "sent" }`). Promise nothing (dates, prices, agreements) they did not tell you.

## Show it, then send

Show the user what `prepareDraft` returned: from, to, cc, subject, text, attachments, and every entry of `warnings`. **"Write" is not "send".** When they agree, send exactly that draft: skill `send-via-smtp`.

Not to be sent now: leave it as a draft. `listDrafts` `{ accountId }` lists drafts, `deleteDraft` `{ draftId }` removes one after the person's yes (it answers `approval_required`; do not repeat it), `openCompose` `{ accountId, mode, replyToId }` opens the composer in the app.

A mail cannot be scheduled: save the draft and make a reminder where the user keeps them (a Task with a date), or send it when they ask.

## What is not possible here

- **An automatic answer while the user is away:** it is set in the mail provider's own settings. Offer to write its text.
- **Changing the signature:** the user does it in the Email settings of RightPlace. `signature: false` leaves it out of one mail.
- **Very large files:** many mail servers refuse more than about 25 MB, and `files` takes about 8 MB. Offer a link to the file.
- **Templates:** keep the text in a document, or start from an earlier mail (`findMail` `{ mailbox: "sent", read: 1 }`).

## Other mail skills

| For | Skill |
|---|---|
| A code or link that just arrived; today's mail; open, mark, move a mail | `inspect-inbox` |
| Find earlier mail | `find-email` |
| Summaries; what waits for an answer; what was agreed | `mail-digest` |
| Send a draft the user agreed to | `send-via-smtp` |
| Open, compare, save attached files | `mail-attachments` |
| Archive, bin, tag, mark many mails; unsubscribe; undo | `mail-cleanup` |
| Tasks, tables and documents out of mail, and back | `mail-to-work` |
| Mail does not arrive or go out; is it genuine? | `mail-trouble` |

Read one with `rprp applet skill --applet @rightplace/email --skill <name>`.
