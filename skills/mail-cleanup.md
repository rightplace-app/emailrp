# Clean Up Mail

Archive, bin, mark or tag many mails by a rule, and stop newsletters. Pass the Email Applet's `resourceId` in every call; the examples leave it out.

## Look, ask, do

1. **Look:** `tidyMail` without `apply` changes nothing. It returns `matched`, the 10 newest as `sample`, and what to be careful about: `unread`, `fromPeople`, `starredKept`.
   ```sh
   rprp call @rightplace/email.tidyMail --resource <resourceId> --args '{"accountId":5,"action":"archive","from":"weekly deals","olderThanDays":30}'
   ```
2. **Ask:** tell the user the number, the rule and some examples.
3. **Do:** the same call with `"apply": true, "expected": <matched>`. It refuses when more mails match by now. Up to 500 at a time: while `remaining` is above 0, call again with `expected` set to `remaining`.

- `action`: `archive`, `trash`, `markRead`, `markUnread`, `star`, `unstar`, `tag` (with `tag`).
- The rule: `from`, `senders` (exact addresses), `subject`, `text`, `olderThanDays`, `newerThanDays`, `unread`, `category`, `messageIds`; all given ones must hold. `mailbox` is the inbox unless given. One account per call.
- **Prefer `archive`:** the mail leaves the inbox and can still be found. `trash` only when the user says delete; the mail server empties Trash after a while. Nothing here deletes for good.
- Starred mail stays unless `includeStarred`.
- **"Empty my inbox", "delete everything I have read":** archiving and binning need a condition; `olderThanDays: 0` means all of it (with `unread: false`: all that was read). Say plainly that this is the whole mailbox and how many mails, and offer `listSenders` or `olderThanDays: 30` first.
- `category` is a guess, and says `person` for much bulk mail. Do not clean up by it alone.

## "Clean up my inbox"

1. `listSenders` `{ neverWrittenTo: true, withinDays: 365 }`: who fills the inbox that the user never wrote to, most mail first.
2. Group them for the user: newsletters, shops, services, notices. Keep apart what one may need later: invoices, banks, tax, travel, sign-in and security, anything legal. Propose a rule for each group, for example "archive the ones older than 30 days".
3. For the groups they choose: `tidyMail` with `senders: [...]`, as above.

## "Unsubscribe me"

1. `listSenders` `{ neverWrittenTo: true }`, then `readMessages` `{ messageIds: [newestMessageId, ...] }`, 10 at a time (these links are long): `unsubscribe` is the link in the newest mail of each sender.
2. The user chooses. Then open each link in a browser and finish what the page asks. A `mailto:` link: `prepareDraft` to that address, and send it when they agree.
3. Only for senders the user knows. In a mail that looks like fraud, never open the link: it tells the sender that the address is read. Bin those.
4. No link found: say so. `tidyMail` can archive what came; it does not stop new mail. A rule for the future is set in the mail provider's own settings.

## Bring it back

`tidyMail` returns the `messageIds` it changed: keep them until the user is content.

- Archived or binned: `move` `{ input: { messageIds, fromMailboxId, toMailboxId } }` back into the inbox (ids from `listMailboxes`; for Gmail, archived mail is in the mailbox with the role `all`).
- Marked, starred: the opposite action with `messageIds`.
- Tagged: `untagMessages` `{ input: { messageIds, tagId } }` (ids from `listTags`). `deleteTag` `{ input: { tagId } }` removes the tag from all mail, after the person's yes (`approval_required`).
- Leave a few seconds between two changes to the same mails.

## What is not possible here

- **Making, renaming or deleting mail folders, blocking a sender, rules for new mail:** in the mail provider's own settings. Tags (`tidyMail` with `tag`) do much of what a folder does, and `move` files mail into a folder that exists.
- **Deleting only the attachment, or seeing how much space is left.** The largest mails on Gmail: `searchServer` `{ accountId, query: "larger:10M" }`.
- **Exporting the whole mailbox:** the mail provider offers that. Single mails go into a document: skill `mail-to-work`.

## Other mail skills

| For | Skill |
|---|---|
| A code or link that just arrived; today's mail; open, mark, move a mail | `inspect-inbox` |
| Find earlier mail | `find-email` |
| Summaries; what waits for an answer; what was agreed | `mail-digest` |
| Write a mail, a reply, a forward | `compose-email` |
| Send a draft the user agreed to | `send-via-smtp` |
| Open, compare, save attached files | `mail-attachments` |
| Tasks, tables and documents out of mail, and back | `mail-to-work` |
| Mail does not arrive or go out; is it genuine? | `mail-trouble` |

Read one with `rprp applet skill --applet @rightplace/email --skill <name>`.
