# Send an Email via SMTP

Hand a fully-assembled draft to `@rightplace/email.send`, which delivers via the account's stored SMTP profile (or refreshed OAuth2 token) and appends a copy to the IMAP Sent folder. Credentials are read server-side from the host vault and never appear in params or responses.

## When to use this skill

- The user has reviewed a draft and says "send it".
- A workflow chained from `compose-email` is ready to deliver.
- The user wants to send a reply or forward.

## Pre-reqs

- A draft assembled by `compose-email` (the exact `input` shape below).
- The Email Applet (an `email` Resource) to send FROM, and with several
  accounts in it the `input.accountId` to send from (`listAccounts`). With one
  account `accountId` is not needed.

`@rightplace/email.send` is `defaultEnabled: false` and `safety:write` — it is
outward-facing and irreversible. ALWAYS confirm before calling.

## The send payload

`@rightplace/email.send` takes a single `input` object (mirrors the Rust
`SendEmailInput`, camelCase). Pass it as
`{ resourceId, input: { … } }`; `resourceId` is the Email Applet to send from, and
a call without it is refused:

```ts
interface SendEmailInput {
  accountId?: number;       // one of the Email Applet's accounts (listAccounts); needed when it has several
  to: string[];             // REQUIRED — ≥1 RFC-5322 address
  subject: string;          // REQUIRED
  bodyText?: string;        // plaintext body
  bodyHtml?: string;        // HTML body (supply at least one of text/html)
  cc?: string[];
  bcc?: string[];
  identityId?: number;      // optional send-identity override
  inReplyTo?: number;       // message id (number) being replied to — for threading
  attachmentIds?: number[]; // ids of ALREADY-STORED draft attachments (see below)
  draftId?: number;         // when sending a previously-saved draft
}
```

Notes:
- There is **no** `from` / `mailboxId` / `bodyType` field — the From address is
  derived host-side from `accountId` (+ optional `identityId`).
- `inReplyTo` is a numeric message id, not a `Message-ID:` header string.
- Attachments are referenced by id, not inlined. To attach a file, first store
  it as a draft attachment (via `email_save_draft` / the draft flow) to get an
  id, then pass it in `attachmentIds`. Inline base64 is NOT supported.

## Sending from the CLI (rprp) without hand-writing JSON

`rprp call '@rightplace/email.send'` can assemble the `input` payload from
`--set` flags by key path — no inline JSON blob, no python/jq for escaping.
The body comes from a file, so apostrophes and newlines need no escaping:

```bash
rprp call '@rightplace/email.send' --resource <email-applet-resource-id> \
  --set 'input.to[]=claudia@example.com' \
  --set-str input.subject='RE: RIGHTPLACE.APP BUILD' \
  --set-file input.bodyText=@reply.txt \
  --set input.inReplyTo=4965
```

- `--set k=v` auto-coerces values: `input.inReplyTo` becomes
  numbers, `true`/`false`/`null` become those literals.
- Use `--set-str` for values that must stay strings even if they look numeric
  (subjects, ids like `007`, version strings like `1.20`).
- `--set 'input.to[]=addr'` appends to the recipients array — repeat it for
  multiple recipients. `input.cc[]` / `input.bcc[]` work the same way.
- `--set-file input.bodyText=@file` reads the body verbatim from a file (no
  shell/JSON escaping for multi-line text or apostrophes). `--set-stdin
  input.bodyText` reads it from stdin instead.
- To start from an existing draft payload and override fields: `--args
  @draft.json` (or `--args -` for stdin JSON), then layer `--set` on top.

Still outward-facing — confirm with the user before running, exactly as for the
method call.

## Steps

### Confirm

1. **Show a one-line summary:** `"Sending from <account email>; to: <to>; subject: <first 40 chars>; body: <N chars>"`.
2. **Ask "send now?"** Halt unless the user explicitly confirms. Do NOT auto-send because the draft looks complete.

### Send

1. **Call `@rightplace/email.send`** with `{ resourceId, input: <SendEmailInput> }`.
   - The host attaches From / Message-ID / Date headers, transmits over SMTP, and appends a copy to the IMAP Sent folder.
   - **Returns `null` on success** (not an id object). Activity logging fires host-side.
2. **Report success** to the user. To look the sent message up afterwards, sync the account (`@rightplace/email.sync`) and find it in the Sent mailbox.

### Handle failure

The method rejects with a string error. Common causes:
- **Auth failure** (bad SMTP credentials / expired OAuth) — surface to the user to fix the credential; do NOT auto-retry.
- **Recipient rejected** — one address bounced; drop it and re-confirm.
- **Connection failure** — SMTP host unreachable; retry later.
- **`Missing required parameter` / validation** — `to` or `subject` is absent or the wrong type.
- **`EMAIL_NOT_CONNECTED`** — the Email Applet has no account on this device; ask the user to open it and connect.

## Constraints

- The credential is read server-side from the host vault; this skill never sees plaintext secrets.
- Call `send` for the Email Applet that should send; name `input.accountId` when it holds several accounts.
- Bouncing recipients are NOT auto-removed from the addressbook.
- Activity logging fires inside the host command; no caller-side logging needed.
