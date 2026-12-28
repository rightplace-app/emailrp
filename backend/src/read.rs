//! Mail as a reader needs it: the plain text of several messages or of a whole
//! conversation in one call, the links and the unsubscribe link in it, and the
//! content of an attachment.

use crate::{arrived, db, field, fetch_attachment, get_message_body, invoke, scope, sql::*, R};
use rp_applet_guest::{now_ms, Ctx, MethodError};
use serde_json::{json, Value};

/// Messages read by one call.
const MAX_MESSAGES: usize = 20;
const DEFAULT_CHARS: usize = 4000;
/// An answer above about 20 kB is put aside and the caller gets a reference to
/// it, so the text of all mails together stays below that unless asked for.
const DEFAULT_BYTES: usize = 10_000;
/// What the whole answer may take, with names, links and addresses.
const ANSWER_BYTES: usize = 18_000;
/// Below this much for each, reading a mail beside a list is not worth it; about
/// `ROW_BYTES` of it are names, addresses and ids.
const READ_BYTES: usize = 700;
const ROW_BYTES: usize = 400;
/// Downloads stop here, so the call answers within its `timeoutMs` (60 s).
const BUDGET_MS: f64 = 40_000.0;
const MAX_LINKS: usize = 40;
const MIN_LINKS: usize = 5;
const PHOTO_BYTES: i64 = 40_000;
const ATTACHMENT_CHARS: usize = 12_000;
/// Bytes of a text attachment that are read into the answer.
const ATTACHMENT_BYTES: i64 = 2 * 1024 * 1024;

pub(crate) fn text<'a>(row: &'a Value, key: &str) -> &'a str {
    row.get(key).and_then(Value::as_str).unwrap_or("")
}

pub(crate) fn marks(n: usize) -> String {
    vec!["?"; n].join(",")
}

/// The first `max` characters, and whether something was cut.
pub(crate) fn cut(text: &str, max: usize) -> (String, bool) {
    match text.char_indices().nth(max) {
        Some((end, _)) => (text[..end].to_owned(), true),
        None => (text.to_owned(), false),
    }
}

/// As many whole characters as fit into `max` bytes.
pub(crate) fn cut_bytes(text: &str, max: usize) -> (String, bool) {
    match text.char_indices().find(|(i, c)| i + c.len_utf8() > max) {
        Some((end, _)) => (text[..end].to_owned(), true),
        None => (text.to_owned(), false),
    }
}

/// The addresses of a stored recipient list: a JSON array, or one text.
pub(crate) fn address_list(row: &Value, key: &str) -> Vec<String> {
    let raw = text(row, key).trim();
    let items: Vec<String> = serde_json::from_str(raw).unwrap_or_else(|_| raw.split(',').map(str::to_owned).collect());
    items.into_iter().map(|a| a.trim().to_owned()).filter(|a| !a.is_empty()).collect()
}

// ── bodies ────────────────────────────────────────────────────────────────

/// The `(text, html)` of a message, downloaded when it is not on this device.
/// Does not mark it read.
pub(crate) fn body(ctx: &Ctx, message_id: &Value) -> Result<(String, String), MethodError> {
    let cached = |ctx: &Ctx| -> Result<(String, String), MethodError> {
        let body = get_message_body(ctx, json!({ "messageId": message_id }))?;
        Ok((text(&body, "bodyText").to_owned(), text(&body, "bodyHtml").to_owned()))
    };
    // A stored body whose file is gone is downloaded again.
    if let Ok((plain, html)) = cached(ctx) {
        if !plain.trim().is_empty() || !html.trim().is_empty() {
            return Ok((plain, html));
        }
    }
    invoke(ctx, "email_fetch_body", json!({ "messageId": message_id, "mailboxId": 0, "uid": 0 }))?;
    cached(ctx)
}

/// Its readable text: the plain part, or the HTML part without its markup.
pub(crate) fn readable(plain: &str, html: &str) -> String {
    let tidy = arrived::tidy(plain);
    if tidy.is_empty() { arrived::html_text(html) } else { tidy }
}

/// `text` without the earlier mails quoted below the answer, and whether there
/// were any. A mail that is nothing but a quote stays as it is.
pub(crate) fn without_quotes(text: &str) -> (String, bool) {
    let lines: Vec<&str> = text.lines().collect();
    let near = |from: usize, starts: &[&str]| lines[from..].iter().skip(1).take(5).any(|l| starts.iter().any(|s| l.trim_start_matches('*').starts_with(s)));
    let starts_quote = |i: usize| -> bool {
        let line = lines[i].trim();
        let wrote = |l: &str| l.ends_with("wrote:") || l.ends_with("작성:") || l.ends_with("schrieb:") || l.ends_with("écrit :") || l.ends_with("escribió:");
        let bare = line.trim_start_matches('*');
        line.starts_with('>')
            || (wrote(line) && (line.contains('@') || line.contains(',')))
            || (line.starts_with("On ") && lines[i..].iter().take(4).any(|l| wrote(l.trim())))
            || line.starts_with("-----Original Message")
            || line.starts_with("-----원본 메시지")
            || (bare.starts_with("From:") && near(i, &["Sent:", "Date:"]) && near(i, &["Subject:", "To:"]))
            || (bare.starts_with("보낸 사람:") && near(i, &["보낸 날짜:", "날짜:"]))
    };
    match (0..lines.len()).find(|i| starts_quote(*i)) {
        Some(0) | None => (text.to_owned(), false),
        Some(i) => (lines[..i].join("\n"), true),
    }
}

// ── links ─────────────────────────────────────────────────────────────────

/// The links of a mail, each address once: `{ text, url }`.
pub(crate) fn links(plain: &str, html: &str) -> Vec<Value> {
    let mut out: Vec<(String, String)> = Vec::new();
    let mut add = |label: String, url: String| {
        let wanted = ["http://", "https://", "mailto:"].iter().any(|s| url.to_ascii_lowercase().starts_with(s));
        if !wanted || out.len() >= MAX_LINKS {
            return;
        }
        match out.iter_mut().find(|(_, have)| *have == url) {
            // An image and a text link to one place: keep the words.
            Some((have, _)) if have.is_empty() => *have = label,
            Some(_) => {}
            None => out.push((label, url)),
        }
    };
    let lower = html.to_ascii_lowercase();
    let mut at = 0;
    while let Some(open) = lower[at..].find("<a").map(|i| at + i) {
        let after = lower[open + 2..].chars().next();
        let Some(end) = lower[open..].find('>').map(|i| open + i) else { break };
        at = end + 1;
        if !after.is_some_and(char::is_whitespace) {
            continue;
        }
        let close = lower[at..].find("</a").map_or(html.len(), |i| at + i);
        if let Some(url) = attribute(&html[open..end], "href") {
            let label = arrived::html_text(&html[at..close]).replace('\n', " ");
            add(cut(&label, 200).0, arrived::entities(&url).trim().to_owned());
        }
    }
    if html.trim().is_empty() {
        for word in plain.split(|c: char| c.is_whitespace() || matches!(c, '<' | '>' | '"' | '(' | ')' | '[' | ']')) {
            add(String::new(), word.trim_end_matches(['.', ',', ';', ':', '!', '?']).to_owned());
        }
    }
    out.into_iter().map(|(label, url)| json!({ "text": label, "url": url })).collect()
}

/// The value of `name` in the text of one tag.
fn attribute(tag: &str, name: &str) -> Option<String> {
    let lower = tag.to_ascii_lowercase();
    let mut from = 0;
    loop {
        let i = from + lower[from..].find(name)?;
        from = i + name.len();
        let parted = lower[..i].ends_with(|c: char| c.is_whitespace() || c == '"' || c == '\'');
        let rest = tag[from..].trim_start();
        let Some(value) = rest.strip_prefix('=').filter(|_| parted) else { continue };
        let value = value.trim_start();
        let quote = value.chars().next().filter(|c| matches!(c, '"' | '\''));
        return Some(match quote {
            Some(q) => value[1..].split(q).next().unwrap_or("").to_owned(),
            None => value.split(char::is_whitespace).next().unwrap_or("").to_owned(),
        });
    }
}

/// The link a newsletter offers to stop it, or null.
pub(crate) fn unsubscribe(links: &[Value]) -> Value {
    const WORDS: &[&str] = &[
        "unsubscribe", "opt out", "opt-out", "optout", "수신거부", "수신 거부", "구독 취소", "구독취소", "구독 해지", "abmelden", "abbestellen",
        "désabonner", "désinscrire", "darse de baja", "cancelar suscripción",
    ];
    let says = |link: &&Value, key: &str| {
        let value = text(link, key).to_lowercase();
        WORDS.iter().any(|w| value.contains(w))
    };
    links.iter().find(|l| says(l, "text")).or_else(|| links.iter().find(|l| says(l, "url"))).cloned().unwrap_or(Value::Null)
}

// ── readMessages ──────────────────────────────────────────────────────────

/// The fields of a message to read, up to `FROM ... JOIN account`.
fn sql_read() -> String {
    format!(
        "SELECT m.id, m.thread_id, m.account_id, a.email AS account, m.subject, m.from_name, m.from_address, \
m.to_addresses, m.cc_addresses, m.date, m.has_attachments, {} AS is_seen FROM message m JOIN account a ON a.id = m.account_id",
        crate::find::SEEN
    )
}

/// The attachments of a message. An image inside the text is one when it is
/// large: phones put photos there; a logo or a line is small.
pub(crate) fn attachment_parts(ctx: &Ctx, message_id: &Value) -> Result<Vec<Value>, MethodError> {
    Ok(all_parts(ctx, message_id)?.into_iter().filter(is_attachment).collect())
}

/// The files of a message, with the small pictures inside its text.
fn all_parts(ctx: &Ctx, message_id: &Value) -> Result<Vec<Value>, MethodError> {
    let rows = db::query(ctx, SQL_LIST_ATTACHMENT_PARTS, vec![message_id.clone()])?;
    Ok(rows.iter().map(db::map_mime_attachment_part).collect())
}

fn is_attachment(p: &Value) -> bool {
    let photo = || text(p, "mimeType").to_lowercase().starts_with("image/") && p["size"].as_i64().unwrap_or(0) >= PHOTO_BYTES;
    p["isInline"] != json!(true) || photo()
}

pub fn read_messages(ctx: &Ctx, params: Value) -> R {
    read_within(ctx, params, ANSWER_BYTES)
}

/// The first mails a finding method answers with, read in the same call: a
/// caller that looks for a mail nearly always reads it next. `rest` is the size
/// of the rest of the answer. Beside a long list fewer mails are read than asked
/// for: an answer over the limit would cost the caller another call.
pub(crate) fn read_first(ctx: &Ctx, params: &Value, found: &[Value], id: &str, rest: usize) -> R {
    let room = ANSWER_BYTES.saturating_sub(rest).max(2_000);
    let wanted = params.get("read").and_then(Value::as_u64).unwrap_or(0) as usize;
    let ids: Vec<Value> = found.iter().take(wanted.min(room / READ_BYTES)).map(|row| row[id].clone()).collect();
    if ids.is_empty() {
        return Ok(json!([]));
    }
    let mut read = read_within(ctx, json!({ "messageIds": ids }), room)?["messages"].take();
    if let Some(mails) = read.as_array_mut() {
        while mails.len() > 1 && json!(mails).to_string().len() > room {
            mails.pop();
        }
    }
    Ok(read)
}

fn read_within(ctx: &Ctx, params: Value, room: usize) -> R {
    let started = now_ms();
    let asked = params.get("maxChars").and_then(Value::as_u64).map(|n| n as usize);
    let (quoted, with_links) = (params["includeQuoted"] == json!(true), params["includeLinks"] == json!(true));
    let ids: Vec<Value> = params.get("messageIds").and_then(Value::as_array).cloned().unwrap_or_default();
    let thread = field(&params, "threadId");
    if ids.is_empty() == thread.is_null() {
        return Err(MethodError::coded("EMAIL_BAD_REQUEST", "Name either messageIds or threadId."));
    }
    let mut left_out = 0;
    let rows = if thread.is_null() {
        let rows = db::query(ctx, &format!("{} WHERE m.id IN ({})", sql_read(), marks(ids.len())), ids.clone())?;
        // In the order asked for.
        ids.iter().filter_map(|id| rows.iter().find(|r| r["id"] == *id).cloned()).collect()
    } else {
        // The latest messages of a long conversation, oldest first.
        let mut rows = db::query(ctx, &format!("{} WHERE m.thread_id = ? ORDER BY m.date DESC, m.id DESC", sql_read()), vec![thread])?;
        left_out = rows.len().saturating_sub(MAX_MESSAGES);
        rows.truncate(MAX_MESSAGES);
        rows.reverse();
        rows
    };
    let mut messages = Vec::new();
    let share = DEFAULT_BYTES.min(room.saturating_sub(ROW_BYTES * rows.len())) / rows.len().max(1);
    for row in &rows {
        let id = &row["id"];
        let read = match now_ms() - started < BUDGET_MS {
            true => body(ctx, id),
            false => Err(MethodError::new("not read: the call ran out of time; ask for this message again")),
        };
        let (plain, html, error) = match read {
            Ok((plain, html)) => (plain, html, Value::Null),
            Err(e) => (String::new(), String::new(), json!(e.message)),
        };
        let all = readable(&plain, &html);
        let (own, had_quote) = if quoted { (all, false) } else { without_quotes(&all) };
        let (shown, truncated) = match asked {
            Some(max) => cut(&own, max),
            None => {
                let (shown, more) = cut(&own, DEFAULT_CHARS);
                let (fits, less) = cut_bytes(&shown, share);
                (fits, more || less)
            }
        };
        let links = links(&plain, &html);
        let attachments: Vec<Value> = match row["has_attachments"].as_i64() {
            Some(0) => Vec::new(),
            _ => attachment_parts(ctx, id)?
                .into_iter()
                .map(|p| json!({ "partSpec": p["partSpec"], "filename": p["filename"], "mimeType": p["mimeType"], "size": p["size"] }))
                .collect(),
        };
        messages.push(json!({
            "id": id, "threadId": row["thread_id"], "accountId": row["account_id"], "account": row["account"],
            "subject": row["subject"], "fromName": row["from_name"], "fromAddress": row["from_address"],
            "to": address_list(row, "to_addresses"), "cc": address_list(row, "cc_addresses"), "date": row["date"],
            "isSeen": row["is_seen"] != json!(0), "text": shown, "truncated": truncated, "quotedLeftOut": had_quote,
            "attachments": attachments, "unsubscribe": unsubscribe(&links),
            "links": if with_links { json!(links) } else { json!([]) }, "linksLeftOut": 0, "error": error,
        }));
    }
    // Links of advertising mail run to hundreds of characters each: the last ones of the
    // mail with the most go first, and how many went is said.
    let mut over = json!(messages).to_string().len().saturating_sub(room);
    while over > 0 {
        let size = |m: &Value| m["links"].as_array().map_or(0, |l| if l.len() > MIN_LINKS { json!(l).to_string().len() } else { 0 });
        let Some(message) = messages.iter_mut().max_by_key(|m| size(m)).filter(|m| size(m) > 0) else { break };
        let gone = message["links"].as_array_mut().and_then(Vec::pop).map_or(0, |l| l.to_string().len() + 1);
        message["linksLeftOut"] = json!(message["linksLeftOut"].as_u64().unwrap_or(0) + 1);
        over = over.saturating_sub(gone);
    }
    // Long names can still make it too long: shorten the texts more.
    let mut limit = share;
    while asked.is_none() && limit > 100 && json!(messages).to_string().len() > room {
        limit = limit * 4 / 5;
        for message in &mut messages {
            let (fits, less) = cut_bytes(text(message, "text"), limit);
            if less {
                message["text"] = json!(fits);
                message["truncated"] = json!(true);
            }
        }
    }
    Ok(json!({ "messages": messages, "olderLeftOut": left_out }))
}

// ── readAttachment ────────────────────────────────────────────────────────

/// The one attachment the call means: by part, by name, or the only one.
pub(crate) fn choose_attachment(ctx: &Ctx, message_id: &Value, part: &str, name: &str) -> R {
    let mut all = all_parts(ctx, message_id)?;
    if !all.iter().any(is_attachment) && !all.iter().any(|p| text(p, "partSpec") == part) {
        // The parts of a message are known once its body was downloaded.
        invoke(ctx, "email_fetch_body", json!({ "messageId": message_id, "mailboxId": 0, "uid": 0 }))?;
        all = all_parts(ctx, message_id)?;
    }
    // A small picture inside the text is meant only when its part is named.
    if let Some(one) = all.iter().find(|p| !part.is_empty() && text(p, "partSpec") == part) {
        return Ok(one.clone());
    }
    let (parts, pictures): (Vec<Value>, Vec<Value>) = all.into_iter().partition(is_attachment);
    let wanted = name.trim().to_lowercase();
    let named = |p: &Value| text(p, "filename").to_lowercase();
    let found: Vec<&Value> = if !part.is_empty() {
        Vec::new()
    } else if wanted.is_empty() {
        parts.iter().collect()
    } else {
        let exact: Vec<&Value> = parts.iter().filter(|p| named(p) == wanted).collect();
        if exact.is_empty() { parts.iter().filter(|p| named(p).contains(&wanted)).collect() } else { exact }
    };
    if let [one] = found[..] {
        return Ok(one.clone());
    }
    let names = |parts: &[Value]| {
        let each = |p: &Value| format!("{} (partSpec {})", p["filename"].as_str().unwrap_or("unnamed"), text(p, "partSpec"));
        parts.iter().take(20).map(each).collect::<Vec<_>>()
    };
    let list = names(&parts);
    let message = match (parts.is_empty(), found.is_empty()) {
        (true, _) if pictures.is_empty() => "This message has no attachment.".to_owned(),
        (true, _) => format!("This message has no attachment, only small pictures inside its text; one is read by its `partSpec`: {}.", names(&pictures).join(", ")),
        (_, true) => format!("No such attachment; this message has: {}.", list.join(", ")),
        _ => format!("Name one attachment (`name` or `partSpec`); this message has: {}.", list.join(", ")),
    };
    Err(MethodError::coded("EMAIL_ATTACHMENT_NOT_FOUND", message))
}

/// Download one part; the stored attachment (`id`, `blobSha256`, `size`, ...).
pub(crate) fn download(ctx: &Ctx, message_id: &Value, part: &Value) -> R {
    fetch_attachment(ctx, json!({ "messageId": message_id, "partSpec": part["partSpec"] }))
}

fn is_text(mime: &str, name: &str) -> bool {
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_lowercase()).unwrap_or_default();
    mime.starts_with("text/")
        || ["application/json", "application/xml", "application/ics", "message/rfc822"].contains(&mime)
        || ["txt", "csv", "tsv", "md", "json", "xml", "html", "htm", "ics", "vcf", "log", "eml", "yaml", "yml", "srt"].contains(&ext.as_str())
}

pub fn read_attachment(ctx: &Ctx, params: Value) -> R {
    let message_id = field(&params, "messageId");
    let part = choose_attachment(ctx, &message_id, text(&params, "partSpec"), text(&params, "name"))?;
    let stored = download(ctx, &message_id, &part)?;
    let (name, mime) = (text(&part, "filename"), text(&part, "mimeType").to_lowercase());
    let size = stored["size"].as_i64().unwrap_or(0);
    let max = params.get("maxChars").and_then(Value::as_u64).map_or(ATTACHMENT_CHARS, |n| n as usize);
    let (mut content, mut truncated) = (Value::Null, false);
    if is_text(&mime, name) && size <= ATTACHMENT_BYTES && stored["blobSha256"].is_string() {
        let blob = invoke(ctx, "email_blob_get", json!({ "sha256": stored["blobSha256"] }))?;
        // Another encoding than UTF-8 is not guessed; the file itself is at `path`.
        if let Ok(decoded) = String::from_utf8(crate::js::base64_decode(text(&blob, "bytesBase64"))) {
            let html = mime == "text/html" || name.to_lowercase().ends_with(".html") || name.to_lowercase().ends_with(".htm");
            let decoded = decoded.trim_start_matches('\u{feff}');
            let (shown, more) = if html { cut(&arrived::html_text(decoded), max) } else { cut(decoded, max) };
            (content, truncated) = (json!(shown), more);
        }
    }
    // Core's own copy under the attachment's name, in a temporary folder.
    let staged = ctx.op("mail.stageAttachmentsForDrag", json!({ "attachmentIds": [stored["id"]] }))?;
    Ok(json!({
        "messageId": message_id, "attachmentId": stored["id"], "partSpec": part["partSpec"], "filename": part["filename"],
        "mimeType": part["mimeType"], "size": size, "path": staged.get(0).cloned().unwrap_or(Value::Null),
        "text": content, "truncated": truncated,
    }))
}

/// The Applet's own addresses, lower-cased: its accounts and their identities.
pub(crate) fn own_addresses(ctx: &Ctx) -> Result<Vec<String>, MethodError> {
    let accounts: Vec<Value> = scope::bound_accounts(ctx)?.unwrap_or_default().into_iter().map(|id| json!(id)).collect();
    if accounts.is_empty() {
        return Ok(Vec::new());
    }
    let m = marks(accounts.len());
    let twice = [accounts.clone(), accounts].concat();
    let rows = db::query(ctx, &format!("SELECT lower(email) AS email FROM account WHERE id IN ({m}) UNION SELECT lower(email) FROM identity WHERE account_id IN ({m})"), twice)?;
    Ok(rows.iter().map(|r| text(r, "email").trim().to_owned()).filter(|a| !a.is_empty()).collect())
}
