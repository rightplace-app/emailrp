//! Mail that has just arrived, and the order of mail by the time it arrived.
//!
//! `findNewMail` asks the mail server, so it does not depend on the background
//! sync: `mail.serverSearch` runs an IMAP SEARCH, stores the matches and
//! returns them; the newest one's body is read with the same operations as
//! `fetchBody` + `getBody`.
//!
//! A `Date` header is what the sender wrote. A year 2611, or a text Core could
//! not parse ("Thu, 28 Mar 2024 9:49:43 +0100"), sorts above every real date.
//! Such a message takes the date of the mail that reached the mailbox just
//! before it (the next lower IMAP UID); its own date is still shown as it is.

use crate::{db, invoke, read, scope, sql::SQL_LIST_MESSAGES_BY_MAILBOX, R};
use rp_applet_guest::{now_ms, sleep_ms, Ctx, MethodError};
use serde_json::{json, Value};

/// Later than any date a real message has: two days ahead covers time zones
/// and slightly wrong clocks. Every parsed date is UTC ISO text.
pub(crate) const FUTURE: &str = "strftime('%Y-%m-%dT%H:%M:%S', 'now', '+2 days')";

/// The date of the newest well-dated mail at or below `uid` in `mailbox`.
pub(crate) fn arrival(mailbox: &str, uid: &str) -> String {
    format!(
        "COALESCE((SELECT m9.date FROM message_mailbox mm9 CROSS JOIN message m9 ON m9.id = mm9.message_id \
WHERE mm9.mailbox_id = {mailbox} AND mm9.uid <= {uid} AND m9.date <= {FUTURE} AND m9.date GLOB '[12][0-9][0-9][0-9]-*' \
ORDER BY mm9.uid DESC LIMIT 1), '')"
    )
}

/// The sort key of a `thread_mailbox tm` row.
pub fn thread_date() -> String {
    let newest = "(SELECT MAX(mm8.uid) FROM message m8 CROSS JOIN message_mailbox mm8 ON mm8.message_id = m8.id \
WHERE m8.thread_id = tm.thread_id AND mm8.mailbox_id = tm.mailbox_id)";
    format!("CASE WHEN tm.latest_date > {FUTURE} THEN {} ELSE COALESCE(tm.latest_date, '') END", arrival("tm.mailbox_id", newest))
}

/// `listMessages` of a mailbox (`?1` mailbox, `?2` limit, `?3` offset): the
/// rows of `SQL_LIST_MESSAGES_BY_MAILBOX`, newest first by arrival. It walks
/// the account's date index and stops at the page, where that text read and
/// sorted every message of the mailbox (4.6 s of Core's 5 s limit on a
/// 123k-message inbox).
pub fn sql_list_messages() -> String {
    let columns = SQL_LIST_MESSAGES_BY_MAILBOX.split(" FROM message m ").next().unwrap_or_default();
    let of_mailbox = "m.account_id = (SELECT account_id FROM mailbox WHERE id = ?1) \
AND EXISTS (SELECT 1 FROM message_mailbox x WHERE x.mailbox_id = ?1 AND x.message_id = m.id)";
    let own_uid = "(SELECT x.uid FROM message_mailbox x WHERE x.mailbox_id = ?1 AND x.message_id = m.id)";
    format!(
        "WITH dated AS (SELECT m.id AS id, m.date AS k FROM message m WHERE {of_mailbox} AND m.date <= {FUTURE} ORDER BY m.date DESC, m.id DESC LIMIT ?2 + ?3), \
odd AS (SELECT m.id AS id, CASE WHEN m.date IS NULL THEN '' ELSE {} END AS k FROM message m WHERE {of_mailbox} AND (m.date IS NULL OR m.date > {FUTURE})), \
page AS (SELECT id, k FROM dated UNION ALL SELECT id, k FROM odd ORDER BY k DESC, id DESC LIMIT ?2 OFFSET ?3) \
{columns} FROM page CROSS JOIN message m ON m.id = page.id CROSS JOIN message_mailbox mm ON mm.message_id = m.id AND mm.mailbox_id = ?1 \
ORDER BY page.k DESC, page.id DESC",
        arrival("?1", own_uid)
    )
}

// ── findNewMail ───────────────────────────────────────────────────────────

const DEFAULT_HOURS: f64 = 24.0;
const DEFAULT_LIMIT: usize = 5;
/// What is asked of a server that cannot search by time or sender itself.
const PLAIN_FETCH: usize = 40;
const BODY_CHARS: usize = 6000;
const BODY_LINKS: usize = 15;
/// Between two looks at the server while waiting.
const PAUSE_MS: f64 = 8_000.0;

struct Wanted {
    from: String,
    subject: String,
    text: String,
}

fn given(params: &Value, key: &str) -> String {
    params.get(key).and_then(Value::as_str).unwrap_or("").split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Gmail's own search syntax. `after:` takes epoch seconds.
fn gmail_query(wanted: &Wanted, since_epoch: &str) -> String {
    let quoted = |v: &str| format!("\"{}\"", v.replace('"', " "));
    let mut parts = vec![format!("after:{since_epoch}")];
    for (operator, value) in [("from:", &wanted.from), ("subject:", &wanted.subject)] {
        if !value.is_empty() {
            parts.push(format!("{operator}{}", quoted(value)));
        }
    }
    if !wanted.text.is_empty() {
        parts.push(wanted.text.clone());
    }
    parts.join(" ")
}

/// Other servers match one text anywhere in the message, headers included.
/// With nothing asked for, `@` matches every message that has a sender.
fn plain_query(wanted: &Wanted) -> String {
    [&wanted.text, &wanted.from, &wanted.subject].into_iter().find(|v| !v.is_empty()).cloned().unwrap_or_else(|| "@".into())
}

fn text<'a>(row: &'a Value, key: &str) -> &'a str {
    row.get(key).and_then(Value::as_str).unwrap_or("")
}

/// When the message arrived: its date, or, for an impossible one, when this
/// device first saw it.
fn arrived_at(message: &Value, future: &str) -> String {
    let date = text(message, "date");
    let real = date.len() >= 19 && date.as_bytes()[4] == b'-' && date.as_bytes()[0].is_ascii_digit() && date < future;
    let shown = if real { date.to_owned() } else { text(message, "createdAt").replacen(' ', "T", 1) };
    shown.chars().take(19).collect()
}

fn holds(message: &Value, keys: &[&str], wanted: &str) -> bool {
    wanted.is_empty() || keys.iter().any(|key| text(message, key).to_lowercase().contains(&wanted.to_lowercase()))
}

/// The matches of one account, newest last known to the server.
fn search_account(ctx: &Ctx, account: &Value, wanted: &Wanted, clock: &Value, limit: usize) -> Result<Vec<Value>, MethodError> {
    let id = account["id"].as_i64().unwrap_or(0);
    let gmail = matches!(text(account, "provider"), "gmail" | "google");
    let boxes = db::query(ctx, "SELECT id, role FROM mailbox WHERE account_id = ? AND role IN ('inbox', 'spam') ORDER BY role", vec![json!(id)])?;
    if !boxes.iter().any(|b| text(b, "role") == "inbox") {
        return Err(MethodError::new("the inbox of this account is not on this device yet"));
    }
    let (query, fetch) = match gmail {
        true => (gmail_query(wanted, text(clock, "since_epoch")), limit),
        false => (plain_query(wanted), PLAIN_FETCH),
    };
    let mut found = Vec::new();
    // A Gmail search covers All Mail whatever mailbox is named; it has no Spam.
    for mailbox in boxes.iter().filter(|b| !gmail || text(b, "role") == "inbox") {
        let rows = invoke(ctx, "email_server_search", json!({ "accountId": id, "mailboxId": mailbox["id"], "query": query, "limit": fetch }))?;
        found.extend(rows.as_array().cloned().unwrap_or_default());
    }
    let own = text(account, "email").trim().to_lowercase();
    found.retain(|m| {
        let sent = wanted.from.is_empty()
            && text(m, "fromAddress").to_lowercase() == own
            && !text(m, "toAddresses").to_lowercase().contains(&own);
        let asked = gmail
            || (holds(m, &["fromAddress", "fromName"], &wanted.from)
                && holds(m, &["subject"], &wanted.subject)
                && arrived_at(m, text(clock, "future")).as_str() >= text(clock, "since"));
        !sent && asked
    });
    Ok(found)
}

/// The newest mail that arrived, read from the mail server: every account of
/// the Applet, or the one named. With `waitSeconds` it looks again until there
/// is one or the time is over.
pub fn find_new_mail(ctx: &Ctx, params: Value) -> R {
    let until = now_ms() + params.get("waitSeconds").and_then(Value::as_f64).unwrap_or(0.0) * 1000.0;
    loop {
        let found = look(ctx, &params)?;
        let some = found["messages"].as_array().is_some_and(|m| !m.is_empty());
        if some || now_ms() + PAUSE_MS > until {
            return Ok(found);
        }
        let next = now_ms() + PAUSE_MS;
        while now_ms() < next {
            sleep_ms(100);
        }
    }
}

fn look(ctx: &Ctx, params: &Value) -> R {
    let wanted = Wanted { from: given(params, "from"), subject: given(params, "subject"), text: given(params, "text") };
    let limit = params.get("limit").and_then(Value::as_u64).map_or(DEFAULT_LIMIT, |n| n as usize);
    let hours = params.get("withinHours").and_then(Value::as_f64).unwrap_or(DEFAULT_HOURS);
    let back = json!(format!("-{} seconds", (hours * 3600.0) as i64));
    let clock = db::query(
        ctx,
        &format!("SELECT strftime('%s', 'now', ?1) AS since_epoch, strftime('%Y-%m-%dT%H:%M:%S', 'now', ?1) AS since, {FUTURE} AS future"),
        vec![back],
    )?;
    let clock = clock.first().cloned().unwrap_or(Value::Null);

    let ids: Vec<Value> = match params.get("accountId").and_then(Value::as_i64) {
        Some(id) => vec![json!(id)],
        None => scope::bound_accounts(ctx)?.unwrap_or_default().into_iter().map(|id| json!(id)).collect(),
    };
    let marks = vec!["?"; ids.len()].join(",");
    let accounts = db::query(ctx, &format!("SELECT id, email, provider FROM account WHERE id IN ({marks}) ORDER BY id"), ids)?;

    let mut found: Vec<(String, Value)> = Vec::new();
    let mut searched = Vec::new();
    let mut failures = Vec::new();
    for account in &accounts {
        let (count, error) = match search_account(ctx, account, &wanted, &clock, limit) {
            Ok(rows) => {
                let count = rows.len();
                for m in rows {
                    let arrived = arrived_at(&m, text(&clock, "future"));
                    let row = json!({
                        "id": m["id"], "accountId": account["id"], "account": account["email"], "threadId": m["threadId"],
                        "subject": m["subject"], "fromName": m["fromName"], "fromAddress": m["fromAddress"],
                        "arrivedAt": format!("{arrived}Z"), "snippet": m["snippet"], "hasAttachments": m["hasAttachments"],
                    });
                    if !found.iter().any(|(_, have)| have["id"] == row["id"]) {
                        found.push((arrived, row));
                    }
                }
                (count, Value::Null)
            }
            Err(e) => {
                failures.push(format!("{}: {}", text(account, "email"), e.message));
                (0, json!(e.message))
            }
        };
        searched.push(json!({ "accountId": account["id"], "account": account["email"], "found": count, "error": error }));
    }
    if !accounts.is_empty() && failures.len() == accounts.len() {
        return Err(MethodError::coded("EMAIL_SERVER_SEARCH_FAILED", format!("The mail server could not be searched. {}", failures.join("; "))));
    }
    found.sort_by(|(a, x), (b, y)| b.cmp(a).then(y["id"].as_i64().cmp(&x["id"].as_i64())));
    found.truncate(limit);
    let messages: Vec<Value> = found.into_iter().map(|(_, row)| row).collect();

    let newest_body = match messages.first() {
        Some(newest) if params["includeBody"] != json!(false) => read_body(ctx, &newest["id"]),
        _ => Value::Null,
    };
    Ok(json!({ "messages": messages, "newestBody": newest_body, "searched": searched, "since": format!("{}Z", text(&clock, "since")) }))
}

/// The readable text and the links of a message, downloaded when it is not on
/// this device. Does not mark it read. A failure is said, not thrown: the list
/// stands.
fn read_body(ctx: &Ctx, message_id: &Value) -> Value {
    let (plain, html, error) = match read::body(ctx, message_id) {
        Ok((plain, html)) => (plain, html, Value::Null),
        Err(e) => (String::new(), String::new(), json!(e.message)),
    };
    let (shown, truncated) = read::cut(&read::readable(&plain, &html), BODY_CHARS);
    let mut links = read::links(&plain, &html);
    links.truncate(BODY_LINKS);
    json!({ "messageId": message_id, "truncated": truncated, "text": shown, "links": links, "error": error })
}

/// Lines trimmed, blank runs and invisible preview padding removed.
pub(crate) fn tidy(raw: &str) -> String {
    let visible: String = raw.chars().filter(|c| !matches!(c, '\u{ad}' | '\u{34f}' | '\u{200b}'..='\u{200f}' | '\u{2060}' | '\u{feff}')).collect();
    let lines = visible.lines().map(|l| l.split_whitespace().collect::<Vec<_>>().join(" "));
    lines.filter(|l| !l.is_empty()).collect::<Vec<_>>().join("\n")
}

/// The text of an HTML-only mail, enough to read it and find a code in it.
pub(crate) fn html_text(html: &str) -> String {
    let lower = html.to_ascii_lowercase();
    let mut out = String::new();
    let mut at = 0;
    while let Some(open) = html[at..].find('<').map(|i| at + i) {
        out.push_str(&html[at..open]);
        let tag = &lower[open + 1..];
        let end = |mark: &str, from: usize| lower[from..].find(mark).map(|i| from + i + mark.len()).unwrap_or(html.len());
        let hidden = ["style", "script", "head", "title"].into_iter().find(|name| {
            tag.strip_prefix(name).is_some_and(|rest| rest.starts_with(|c: char| c == '>' || c == '/' || c.is_whitespace()))
        });
        at = match hidden {
            Some(name) => end(">", end(&format!("</{name}"), open)),
            None if tag.starts_with("!--") => end("-->", open),
            None => end(">", open),
        };
        let name: String = tag.trim_start_matches('/').chars().take_while(char::is_ascii_alphanumeric).collect();
        // Inline tags do not part a word (a code may sit in several spans).
        match name.as_str() {
            "a" | "b" | "em" | "font" | "i" | "span" | "strong" | "u" => {}
            "td" | "th" => out.push(' '),
            _ => out.push('\n'),
        }
    }
    out.push_str(&html[at..]);
    tidy(&entities(&out))
}

pub(crate) fn entities(raw: &str) -> String {
    let mut out = String::new();
    let mut rest = raw;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        let decoded = rest[1..].char_indices().take(10).find(|(_, c)| *c == ';').and_then(|(end, _)| {
            let name = &rest[1..1 + end];
            let c = match name {
                "amp" => '&',
                "lt" => '<',
                "gt" => '>',
                "quot" => '"',
                "apos" => '\'',
                "nbsp" => ' ',
                _ => {
                    let number = name.strip_prefix('#')?;
                    let code = match number.strip_prefix(['x', 'X']) {
                        Some(hex) => u32::from_str_radix(hex, 16),
                        None => number.parse(),
                    };
                    char::from_u32(code.ok()?)?
                }
            };
            Some((c, end + 2))
        });
        let (c, used) = decoded.unwrap_or(('&', 1));
        out.push(c);
        rest = &rest[used..];
    }
    out.push_str(rest);
    out
}
