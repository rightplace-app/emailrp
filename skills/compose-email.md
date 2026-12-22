# Compose an Email

Assemble a `SendEmailInput` payload — account / to / cc / bcc / subject / body — ready to hand to `@rightplace/email.send`. Pure composition; no transport.

## When to use this skill

- The user asks "draft an email to <person> about <topic>".
- A workflow needs a structured payload before delivering via SMTP.
- The user wants to chain compose → review → send across multiple turns.

## Steps

### Resolve the sending account

1. **Pick the Email Applet** — each Email Applet (an `email` Resource) holds
   one or more email accounts, and calls made for it send FROM one of them.
   List the user's Email Applets (Resources of type `email`) and, when more
   than one exists, confirm with the user which one to send from. When the
   Applet holds one account, leave `accountId` out and it is used; when it
   holds several (`listAccounts`), set `input.accountId` to the one the user
   chose. Never set a `from` field.

### Assemble the payload

Build the `input` object handed to `@rightplace/email.send` (mirrors the Rust
`SendEmailInput`, camelCase):

```ts
interface SendEmailInput {
  accountId?: number;       // one of the Email Applet's accounts (listAccounts); needed when it has several
  to: string[];             // REQUIRED — ≥1 RFC-5322 address
  subject: string;          // REQUIRED — non-empty
  bodyText?: string;        // plaintext body
  bodyHtml?: string;        // HTML body (supply at least one of text/html)
  cc?: string[];
  bcc?: string[];
  identityId?: number;      // optional send-identity override
  inReplyTo?: number;       // parent message id (number) — for replies
  attachmentIds?: number[]; // ids of already-stored draft attachments
  draftId?: number;         // when re-sending a saved draft
}
```

1. **Validate addresses.** Each entry in `to` / `cc` / `bcc` must contain `@`. Reject empty strings. `to` needs at least one entry.
2. **Subject.** Trim; reject `""`. For replies, prefix with `Re: ` if the parent subject doesn't already.
3. **Body.** Provide `bodyText` (plaintext, newlines preserved) and/or `bodyHtml`. For HTML, never inline external script/style — the SMTP server may reject. There is no `body`/`bodyType` field; pick the explicit field(s).
4. **Threading (replies).** Pull the parent via `@rightplace/email.get` with
   `{ resourceId, messageId: <number> }`. Set `inReplyTo` to the parent's numeric message id
   (NOT a `Message-ID:` header string). Replies always create a new send — never
   overwrite the original.
5. **Attachments.** Reference already-stored draft attachments by id in
   `attachmentIds`. Inline base64 is NOT supported — store the file as a draft
   attachment first (via the draft flow / `email_save_draft`) to obtain an id.

### Hand off

Pass the assembled `input` and the Email Applet's `resourceId` into the **send-via-smtp** skill. Don't call
`@rightplace/email.send` from inside this skill — separation lets the user review
the draft first.

## Constraints

- This skill must NOT touch credentials. The host vault holds the SMTP password / OAuth token — `@rightplace/email.send` reads it server-side.
- Call `send` for the Email Applet (Resource) whose account sends; name `input.accountId` when it holds several accounts.
- Don't mutate the parent message — replies always create a new send, never overwrite the original.
