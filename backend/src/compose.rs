//! Writing mail without a window: a draft with the right recipients, subject,
//! quoted mail, signature and attachments, which the person reads, and the
//! sending of exactly that draft.
//!
//! Replies and forwards are put together as the page's composer does
//! (`page/mail/ComposePane.tsx`).

use crate::{db, field, invoke, read, read::text, scope, sql::*, R};
use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Value};

/// A larger original is quoted as text only.
const MAX_QUOTED_HTML: usize = 1_500_000;

fn bad(message: impl Into<String>) -> MethodError {
    MethodError::coded("EMAIL_BAD_REQUEST", message)
}

fn escape(raw: &str) -> String {
    raw.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// Plain text as HTML: blank lines part paragraphs, other lines break.
fn paragraphs(raw: &str) -> String {
    let normal = raw.replace("\r\n", "\n");
    normal.trim().split("\n\n").map(|p| format!("<p>{}</p>", escape(p.trim_matches('\n')).replace('\n', "<br>"))).collect()
}

/// The bare address in `Name <address>`, lower-cased.
fn address_of(raw: &str) -> String {
    let inner = raw.rsplit_once('<').and_then(|(_, r)| r.split_once('>')).map_or(raw, |(a, _)| a);
    inner.trim().to_lowercase()
}

fn given_list(params: &Value, key: &str) -> Option<Vec<String>> {
    let list = params.get(key)?.as_array()?;
    Some(list.iter().filter_map(Value::as_str).map(|a| a.trim().to_owned()).filter(|a| !a.is_empty()).collect())
}

/// `base` and `extra` without the addresses in `skip` and without repeats.
fn merged(base: Vec<String>, extra: Vec<String>, skip: &[String]) -> Vec<String> {
    let mut seen: Vec<String> = skip.to_vec();
    base.into_iter()
        .chain(extra)
        .filter(|a| {
            let address = address_of(a);
            let new = !address.is_empty() && !seen.contains(&address);
            seen.push(address);
            new
        })
        .collect()
}

fn prefixed(subject: &str, prefix: &str, same: &[&str]) -> String {
    let lower = subject.trim().to_lowercase();
    if same.iter().any(|s| lower.starts_with(s)) { subject.trim().to_owned() } else { format!("{prefix} {}", subject.trim()) }
}

/// The signature assigned to the account, as the composer adds it.
fn signature(ctx: &Ctx, account: &Value) -> Result<Option<String>, MethodError> {
    let rows = db::query(ctx, "SELECT s.body_html FROM account_signature x JOIN signature s ON s.id = x.signature_id WHERE x.account_id = ?", vec![account.clone()])?;
    Ok(rows.first().map(|r| text(r, "body_html").to_owned()).filter(|s| !s.trim().is_empty()))
}

/// Store the attachments the call names as pending draft attachments.
fn attach(ctx: &Ctx, params: &Value, original: Option<&Value>) -> Result<Vec<Value>, MethodError> {
    let mut ids = Vec::new();
    let mut wanted: Vec<(Value, Value)> = Vec::new();
    // A forwarded mail takes its attachments with it.
    if let Some(original) = original.filter(|o| params["mode"] == json!("forward") && o["has_attachments"] != json!(0)) {
        let id = &original["id"];
        invoke(ctx, "email_fetch_body", json!({ "messageId": id, "mailboxId": 0, "uid": 0 }))?;
        wanted.extend(read::attachment_parts(ctx, id)?.into_iter().map(|part| (id.clone(), part)));
    }
    let named: Vec<Value> = params.get("attachments").and_then(Value::as_array).cloned().unwrap_or_default();
    if !named.is_empty() {
        let messages: Vec<Value> = named.iter().map(|a| field(a, "messageId")).collect();
        scope::check_messages(ctx, &messages)?;
    }
    for item in &named {
        let id = field(item, "messageId");
        let part = read::choose_attachment(ctx, &id, text(item, "partSpec"), text(item, "name"))?;
        if !wanted.iter().any(|(have, p)| *have == id && p["partSpec"] == part["partSpec"]) {
            wanted.push((id, part));
        }
    }
    for (message, part) in &wanted {
        let stored = read::download(ctx, message, part)?;
        // The file is in Core's store already; the draft refers to it.
        let row = db::exec(
            ctx,
            "INSERT INTO draft_attachment (draft_id, filename, mime_type, size, blob_sha256) VALUES (NULL, ?, ?, ?, ?)",
            vec![field(part, "filename"), field(&stored, "mimeType"), field(&stored, "size"), field(&stored, "blobSha256")],
        )?;
        ids.push(field(&row, "lastInsertId"));
    }
    for file in params.get("files").and_then(Value::as_array).into_iter().flatten() {
        let stored = ctx.op("mail.addDraftFile", json!({ "fileName": file["name"], "contentBase64": file["contentBase64"] })).map_err(|e| {
            let e = MethodError::from(e);
            if e.code.as_deref() == Some("unsupported") || e.message.contains("not available") {
                return MethodError::coded("EMAIL_FILES_NOT_SUPPORTED", "This version of RightPlace cannot attach a file by its content; let the person add it in the app (`openCompose`).");
            }
            e
        })?;
        ids.push(field(&stored, "id"));
    }
    Ok(ids)
}

pub fn prepare_draft(ctx: &Ctx, params: Value) -> R {
    let mode = params.get("mode").and_then(Value::as_str).unwrap_or("new").to_owned();
    let (reply, forward) = (mode == "reply" || mode == "replyAll", mode == "forward");
    let account = field(&params, "accountId");
    let message_id = field(&params, "messageId");
    if (reply || forward) && message_id.is_null() {
        return Err(bad(format!("mode \"{mode}\" needs the messageId it is about.")));
    }
    let original = match reply || forward {
        true => Some(db::query(ctx, SQL_GET_MESSAGE, vec![message_id.clone()])?.into_iter().next().ok_or_else(|| MethodError::coded("not_found", "No such message."))?),
        false => None,
    };
    let own = read::own_addresses(ctx)?;

    // Recipients.
    let mut to = given_list(&params, "to");
    let mut cc = given_list(&params, "cc").unwrap_or_default();
    let bcc = given_list(&params, "bcc").unwrap_or_default();
    if let (Some(m), true) = (&original, reply) {
        let from = text(m, "from_address").to_owned();
        let answer_to = read::address_list(m, "reply_to");
        // Answering a mail sent from this same account goes on to the people it
        // went to. One from another account of the person is answered to there.
        let sender = db::query(ctx, "SELECT lower(email) AS email FROM account WHERE id = ?1 UNION SELECT lower(email) FROM identity WHERE account_id = ?1", vec![account.clone()])?;
        let base = if sender.iter().any(|r| text(r, "email").trim() == address_of(&from)) {
            read::address_list(m, "to_addresses")
        } else if answer_to.is_empty() {
            vec![from]
        } else {
            answer_to
        };
        let to = to.get_or_insert(base);
        if mode == "replyAll" {
            let mut skip = own.clone();
            skip.extend(to.iter().map(|a| address_of(a)));
            let others = [read::address_list(m, "to_addresses"), read::address_list(m, "cc_addresses")].concat();
            cc = merged(others, cc, &skip);
        }
    }
    let to = merged(to.unwrap_or_default(), Vec::new(), &[]);
    for address in to.iter().chain(&cc).chain(&bcc) {
        let bare = address_of(address);
        if !bare.contains('@') || bare.contains(char::is_whitespace) || bare.starts_with('@') || bare.ends_with('@') {
            return Err(bad(format!("\"{address}\" is not an email address.")));
        }
    }

    // Subject and text.
    let given = params.get("subject").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty());
    let subject = match (&original, given) {
        (_, Some(subject)) => subject.to_owned(),
        (Some(m), None) if reply => prefixed(text(m, "subject"), "Re:", &["re:"]),
        (Some(m), None) => prefixed(text(m, "subject"), "Fwd:", &["fwd:", "fw:"]),
        (None, None) => String::new(),
    };
    let own_text = text(&params, "text").trim().to_owned();
    let own_html = params.get("html").and_then(Value::as_str).filter(|h| !h.trim().is_empty()).map(str::to_owned);
    let shown = if own_text.is_empty() { crate::arrived::html_text(own_html.as_deref().unwrap_or("")) } else { own_text };
    let mut body_html = own_html.unwrap_or_else(|| paragraphs(&shown));
    let mut body_text = shown.clone();
    if params["signature"] != json!(false) {
        if let Some(signature) = signature(ctx, &account)? {
            body_text.push_str(&format!("\n\n--\n{}", crate::arrived::html_text(&signature)));
            body_html.push_str(&format!("<br><div class=\"rp-signature\" style=\"color: #888; font-size: 0.9em;\">--<br>{signature}</div>"));
        }
    }
    if let Some(m) = original.as_ref().filter(|_| forward || params["includeOriginal"] != json!(false)) {
        let (plain, html) = read::body(ctx, &message_id)?;
        let words = read::readable(&plain, &html);
        let quoted = if html.trim().is_empty() || html.len() > MAX_QUOTED_HTML { format!("<pre>{}</pre>", escape(&words)) } else { html };
        let (date, name, address) = (text(m, "date"), text(m, "from_name"), text(m, "from_address"));
        if reply {
            let who = if name.is_empty() { address } else { name };
            body_text.push_str(&format!("\n\nOn {date}, {who} wrote:\n{}", words.lines().map(|l| format!("> {l}")).collect::<Vec<_>>().join("\n")));
            body_html.push_str(&format!("<p>On {}, {} wrote:</p><blockquote>{quoted}</blockquote>", escape(date), escape(who)));
        } else {
            let subject = text(m, "subject");
            body_text.push_str(&format!("\n\n--- Forwarded message ---\nFrom: {name} <{address}>\nDate: {date}\nSubject: {subject}\n\n{words}"));
            body_html.push_str(&format!(
                "<p>--- Forwarded message ---</p><p>From: {} &lt;{}&gt;<br>Date: {}<br>Subject: {}</p><br>{quoted}",
                escape(name), escape(address), escape(date), escape(subject)
            ));
        }
    }

    let attachment_ids = attach(ctx, &params, original.as_ref())?;
    let list = |items: &[String]| if items.is_empty() { Value::Null } else { json!(items) };
    let draft = invoke(ctx, "email_save_draft", json!({ "input": {
        "accountId": account, "identityId": null, "to": list(&to), "cc": list(&cc), "bcc": list(&bcc),
        "subject": subject, "bodyText": body_text, "bodyHtml": body_html, "inReplyToMessageId": if reply { message_id } else { Value::Null },
        "isReply": reply, "isForward": forward, "draftId": field(&params, "draftId"), "attachmentIds": attachment_ids,
    } }))?;
    summary(ctx, &draft["id"], &shown)
}

/// What the person has to see before the draft goes out.
fn summary(ctx: &Ctx, draft_id: &Value, shown: &str) -> R {
    let draft = draft(ctx, draft_id)?;
    let attachments = attachments(ctx, draft_id)?;
    let (to, cc, bcc) = (read::address_list(&draft, "to_addresses"), read::address_list(&draft, "cc_addresses"), read::address_list(&draft, "bcc_addresses"));
    let mut warnings = Vec::new();
    if to.is_empty() {
        warnings.push("It has no recipient yet.".to_owned());
    }
    if text(&draft, "subject").trim().is_empty() {
        warnings.push("It has no subject.".to_owned());
    }
    if let Some(address) = to.iter().find(|a| ["noreply", "no-reply", "donotreply", "do-not-reply"].iter().any(|n| address_of(a).contains(n))) {
        warnings.push(format!("{address} looks like an address nobody reads."));
    }
    let lower = shown.to_lowercase();
    if attachments.is_empty() && ["attached", "attachment", "enclosed", "첨부"].iter().any(|w| lower.contains(w)) {
        warnings.push("The text speaks of an attachment, but none is attached.".to_owned());
    }
    Ok(json!({
        "draftId": draft_id, "from": draft["account"], "to": to, "cc": cc, "bcc": bcc, "subject": text(&draft, "subject"),
        "text": shown, "attachments": attachments.iter().map(|a| json!({ "filename": a["filename"], "size": a["size"] })).collect::<Vec<_>>(),
        "warnings": warnings,
    }))
}

pub(crate) fn draft(ctx: &Ctx, draft_id: &Value) -> R {
    db::query(
        ctx,
        "SELECT d.id, d.account_id, a.email AS account, d.identity_id, d.in_reply_to_message_id, d.subject, d.to_addresses, d.cc_addresses, d.bcc_addresses, d.body_text, d.body_html \
FROM draft d JOIN account a ON a.id = d.account_id WHERE d.id = ?",
        vec![draft_id.clone()],
    )?
    .into_iter()
    .next()
    .ok_or_else(|| MethodError::coded("not_found", "No such draft; it was sent or deleted."))
}

pub(crate) fn attachments(ctx: &Ctx, draft_id: &Value) -> Result<Vec<Value>, MethodError> {
    db::query(ctx, "SELECT id, filename, size FROM draft_attachment WHERE draft_id = ? ORDER BY id", vec![draft_id.clone()])
}

/// Send a saved draft exactly as it is, attachments included.
pub fn send_draft(ctx: &Ctx, params: Value) -> R {
    let draft_id = field(&params, "draftId");
    let draft = draft(ctx, &draft_id)?;
    let to = read::address_list(&draft, "to_addresses");
    let subject = text(&draft, "subject").trim().to_owned();
    if to.is_empty() || subject.is_empty() {
        return Err(MethodError::coded("EMAIL_DRAFT_INCOMPLETE", format!("The draft has no {}.", if to.is_empty() { "recipient" } else { "subject" })));
    }
    let attachments = attachments(ctx, &draft_id)?;
    let (cc, bcc) = (read::address_list(&draft, "cc_addresses"), read::address_list(&draft, "bcc_addresses"));
    invoke(ctx, "email_send", json!({ "input": {
        "accountId": draft["account_id"], "identityId": draft["identity_id"], "to": to, "cc": cc, "bcc": bcc, "subject": subject,
        "bodyText": draft["body_text"], "bodyHtml": draft["body_html"], "inReplyTo": draft["in_reply_to_message_id"],
        "attachmentIds": attachments.iter().map(|a| a["id"].clone()).collect::<Vec<_>>(), "draftId": draft_id,
    } }))?;
    // Core deletes the draft; its attachment rows would stay behind.
    let _ = db::exec(ctx, "DELETE FROM draft_attachment WHERE draft_id = ?", vec![draft_id]);
    Ok(json!({ "sent": true, "from": draft["account"], "to": to, "cc": cc, "bcc": bcc, "subject": subject, "attachments": attachments.len() }))
}
