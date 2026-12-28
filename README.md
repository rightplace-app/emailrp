# Email

The RightPlace Email Applet (`@rightplace/email`): one or more email
accounts per Email Applet. Gmail signs in with the user's own Google OAuth client; any IMAP/SMTP
account connects with a password or app password.

In-app layout: `page/` (the page, built by RightPlace's kit; npm packages in
`page/package.json`) and `backend/` (Rust methods, `portable-wasm-v1`). The
Applet runs in the lowest class: its methods reach Core only through the
`mail.*` operations, behind the `email:*` scopes; its page reaches Core only
through its own methods and the SDK.

Released with RightPlace's developer key from RightPlace Core (Write release).
What people ask of it, and which tool and skill answers: `docs/requests.md`.

Backend tests: `cargo test --manifest-path backend/Cargo.toml`.

Moved here on 2026-12-11 from `rightplace-applets/core/applets/email`
(last commit there `9dbc7cc`).
