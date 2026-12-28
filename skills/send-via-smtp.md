# Send an Email

Send a draft that the user has seen and agreed to. Pass the Email Applet's `resourceId` in every call; the examples leave it out.

```sh
rprp call @rightplace/email.sendDraft --resource <resourceId> --args '{"draftId":12}'
```

It sends the saved draft as it is, attachments included, and answers with what went out to whom. Write the draft with `prepareDraft` (skill `compose-email`).

## Before

- **The user said to send this mail**, after seeing its recipients, subject and text. A mail cannot be called back. "Looks good" to a text you only showed in chat is not yet a yes to the recipients: show them too.
- Something changed since: rewrite the draft (`prepareDraft` with `draftId`) and show it again.
- Several mails (one to each of ten people): show the list of recipients and one full example, get one yes for exactly that list, then send them one by one and report each.

## After

- Report from, to and subject. Do not send again to be sure: `EMAIL_NOT_IN_ACCOUNT` for a `draftId` you just sent means it is gone because it was sent.
- Did it arrive? The server took it; that is all that is known. A bounce comes back as a mail from `mailer-daemon`: `findNewMail` `{ from: "mailer-daemon", withinHours: 0.5 }` a minute later.

## When it fails

- Wrong password or expired sign-in: `testConnection` `{ accountId }`, then skill `mail-trouble`. Do not try again and again.
- An address was refused: the draft is still there; correct it with the user.
- The connection broke while sending: **it may have gone out.** Look first: `findMail` `{ mailbox: "sent", subject: "..." , server: "always" }`.

`send` `{ input: { accountId, to, subject, bodyText, ... } }` sends fields without a draft, quote or signature. It is for automations the user has set up with fixed texts.

## What is not possible

Say so at once, do not look for a way:

- **Take back or change a sent mail.** Offer a short correction: skill `compose-email`.
- **See whether it was read, or ask for a read receipt.** `findMail` `{ from }` shows whether they answered.
- **Send later or at intervals.** Leave the draft and make a Task with the date.
- **Encrypt it or put a password on it.** Offer to put the secret part into a file with a password that the user makes, and to tell the password another way than by mail.

## Other mail skills

| For | Skill |
|---|---|
| A code or link that just arrived; today's mail; open, mark, move a mail | `inspect-inbox` |
| Find earlier mail | `find-email` |
| Summaries; what waits for an answer; what was agreed | `mail-digest` |
| Write a mail, a reply, a forward | `compose-email` |
| Open, compare, save attached files | `mail-attachments` |
| Archive, bin, tag, mark many mails; unsubscribe; undo | `mail-cleanup` |
| Tasks, tables and documents out of mail, and back | `mail-to-work` |
| Mail does not arrive or go out; is it genuine? | `mail-trouble` |

Read one with `rprp applet skill --applet @rightplace/email --skill <name>`.
