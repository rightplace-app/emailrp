# What people ask of their mail

1,104 requests the Email Applet's tools and skills are made for, in the words a person would use: long and short, polite
and not, misspelt, as a follow-up, in Korean, English and a few other languages, for one step and for many Applets.
The names in them are invented. When a tool or a skill changes, go through the ones it touches; add the ones that turn up in use.

| Table | Requests | Right skill first | In the first three |
|---|---|---|---|
| [A. New mail](requests/A.md) | 110 | 74 | 108 |
| [B. Finding earlier mail](requests/B.md) | 167 | 91 | 152 |
| [C. Summaries and answers that are due](requests/C.md) | 117 | 94 | 114 |
| [D. Writing and sending](requests/D.md) | 179 | 119 | 160 |
| [E. Attachments](requests/E.md) | 102 | 91 | 102 |
| [F. Cleaning up](requests/F.md) | 118 | 102 | 115 |
| [G. Trouble and doubt](requests/G.md) | 102 | 82 | 99 |
| [H. Several steps and several Applets](requests/H.md) | 147 | 106 | 139 |
| [I. Short, misspelt and follow-up requests](requests/I.md) | 62 | 48 | 58 |
| **All** | **1,104** | **807 (73%)** | **1,047 (95%)** |

## What was run (2026-12-28, RightPlace Core Internal, two Gmail accounts)

| Mark | Requests | Meaning |
|---|---|---|
| ✅ | 725 | Every call of the way was run for this request (the first ones by hand) and its answer checked: only mail that fits, newest first, within the size limit. Changing many mails (`T`) was only looked at, not done |
| 📝 | 164 | A way that writes, sends, moves or sets something: the same kind of call was run on marked test mails and drafts, not with this request's own words |
| 🟡 | 168 | The mail calls were run; the step with another Applet, the browser, files or a schedule was not |
| ⛔ | 42 | Not possible with mail; the skill says so and what to do in its place |
| ⬜ | 5 | Not run |

`·` behind a mark (67 requests): the call answered, but these two accounts have no such mail.

107 of them (attachments, archiving on Gmail, statistics) had to wait for the desktop build installed on 2026-12-28 13:25, and
were run on it. In an older RightPlace a downloaded attachment may be base64 text, and an archived mail stays in Gmail's inbox.

Not covered: whether an AI, given only the sentence, really takes this way; other mail servers than Gmail; deleting for good.
Searches of new requests ran with `server: "never"` unless the way says `srv=always`; the ones that go on to the mail server take 1 to 5 seconds, on a computer short of memory up to 30.

## Reading a table

- **Skill:** the one that fits; several, best first, when more than one does the job.
- **Found:** the place of a fitting skill when `rprp discover skill` is asked with the English words, beside all other installed skills. `-`: not in the first ten.
- **Way** of the first requests names the tools. The others are written short, and `scripts/check-requests.py` runs them:

| Short | Call | Short | Call |
|---|---|---|---|
| `F` | `findMail` (`w` words, `n` limit, `r` read, `att`, `star`, `srv` server) | `N` | `findNewMail` (`h` withinHours) |
| `R`, `RT` | `readMessages` of the found mails, of the conversation | `W` | `listWaiting` |
| `S` | `listSenders` | `T` | `tidyMail` |
| `D`, `SD` | `prepareDraft`, `sendDraft` | `DR`, `DD` | `listDrafts`, `deleteDraft` |
| `A`, `PARTS` | `readAttachment`, `listAttachmentParts` | `SV` | `searchServer` |
| `MV`, `DEL` | `move`, `deleteMessages` | `MB`, `AC` | `listMailboxes`, `listAccounts` |
| `TC`, `SS`, `SY` | `testConnection`, `syncStatus`, `sync` | `TS`, `TL`, `TG`, `CT`, `GS` | `getTimeseries`, `listTable`, `listTags`, `listContacts`, `getSender` |
| `NW:name` | that method | `X:name` | another Applet or program; `X:clock` a schedule |

`$person`, `$company`, `$news`, `$work` and the like stand for a sender, a newsletter or an account that the script picks from the mailbox it runs on.

```sh
python3 scripts/check-requests.py find B D                 # the skill search, for these tables
python3 scripts/check-requests.py run <resourceId> A F     # the mail calls; changes no mail
```

After a change to a skill, end Dev mode and start it again before `find`: a rebuild alone does not bring the new texts into the search.

## What the 1,104 requests showed

| Found | Done |
|---|---|
| The right skill came first for 605 (55%) and among the first three for 921 (83%). For the first 110 requests alone it had been 91 | Each skill has 24 example requests (`skills/*.search.json`): 73% and 95%. Of the 626 requests that resemble no example: 69% and 94%, before 56% and 86% |
| `findMail` with 50 rows and 10 read mails went over the size limit, so an agent had to call again | Beside a long list fewer mails are read; the answer always fits |
| `readMessages` with links of three newsletters went over it too | The last links are left out and counted in `linksLeftOut` |
| "Empty my inbox" was refused, and the skill did not say how to go on | `mail-cleanup` says it |
| 30 things mail cannot do (take back, read receipt, encrypt, folders, headers, ...) stood in no skill | They do now, with what to offer in their place |
| `getTimeseries` failed for one account because of one broken date | Fixed in RightPlace (`40dd5a3cb4`), in the build of 2026-12-28 13:25 |
| A read of all mail takes 0.2 s, but on a computer short of memory more than the 5 s Core allows, and the agent got `interrupted` | It is asked once more; then `EMAIL_COMPUTER_BUSY` says what to do |
| A mail whose only files are small pictures inside its text answered "no attachment" | The pictures are named, and one is read by its `partSpec` |
