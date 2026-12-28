# Mail Trouble

Mail does not arrive, cannot be sent, or looks suspicious. Pass the Email Applet's `resourceId` in every call; the examples leave it out.

## "I am not getting any mail"

1. `listAccounts` `{}`: `authStatus` other than `ok`, or an account the user expects is missing.
2. `testConnection` `{ accountId }` signs in now and shows the step that fails: `tcp` or `tls` is the network or the server's address, `imap_auth` is the password or sign-in.
3. `syncStatus` `{ accountId }`: `lastError`, `failed`, `backoffUntil`, and `mailboxes[].lastSyncedAt`. All is old but the test passes: `syncMailbox` `{ accountId }`, then look again. `failed` above 0: `repairSync` `{ accountId }` (deletes nothing).
4. `findNewMail` `{ withinHours: 24 }` asks the server itself. The mail is there but not in the app: syncing is the problem. It is not there either: the mail never came.

| Found | Tell the user |
|---|---|
| `imap_auth` fails | Sign in again in the Email Applet's settings. Gmail needs its own app password or Google sign-in. Never ask for the password yourself. |
| `tcp` or `tls` fails | The network, a VPN, or a wrong server name. |
| All fine | Nothing is wrong here: look in Spam, and ask the sender for the exact address. |

## "That one mail did not come"

`findMail` `{ from, server: "always" }` everywhere, then `mailbox: "spam"` and `"trash"`, then every account: it may have gone to the other address. Bring it out of Spam with `move` into the inbox.

## "My mail did not get there"

1. `findMail` `{ to: "...", mailbox: "sent", server: "always" }`: did it leave? Is the address right, letter for letter?
2. A bounce: `findMail` `{ from: "mailer-daemon", after }`; `readMessages` gives the reason. "User unknown" is a wrong address, "mailbox full" and "try later" pass, "rejected" or "blocked" is a decision of their server.
3. No bounce: it was delivered or is in their Spam. Only the recipient can tell.

## "Is this mail real?"

Look, open nothing: `readMessages` `{ messageIds: [id], includeLinks: true }`.

- **The address, not the name:** the part after `@` must be the company's own domain. Look for swapped letters and extra words.
- **The links:** the host of each `url` against that domain. The words of a link may name another address than it opens.
- **The history:** `findMail` `{ from: "<the real domain>" }`. Does the company usually write from there?
- **What it wants:** haste, a password, a payment, changed bank details, a file to open.

Say what you saw and how sure you are. You cannot prove that a mail is real. For money or changed bank details: call the sender on a number that is not from the mail. Never open its links or files to find out. When it is fraud: `tidyMail` `{ accountId, action: "trash", messageIds: [id] }` after the user agrees, and do not answer it.

## Other mail skills

| For | Skill |
|---|---|
| A code or link that just arrived; today's mail; open, mark, move a mail | `inspect-inbox` |
| Find earlier mail | `find-email` |
| Summaries; what waits for an answer; what was agreed | `mail-digest` |
| Write a mail, a reply, a forward | `compose-email` |
| Send a draft the user agreed to | `send-via-smtp` |
| Open, compare, save attached files | `mail-attachments` |
| Archive, bin, tag, mark many mails; unsubscribe; undo | `mail-cleanup` |
| Tasks, tables and documents out of mail, and back | `mail-to-work` |

Read one with `rprp applet skill --applet @rightplace/email --skill <name>`.
