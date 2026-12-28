//! `findMail`: one search over every account with short rows, on this computer
//! first and on the mail server when nothing is found here.

use crate::{arrived::{self, FUTURE}, db, invoke, literal_fts_query, read::{cut, cut_bytes, marks, own_addresses, text}, scope, R};
use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Value};

const DEFAULT_LIMIT: usize = 20;
const SNIPPET: usize = 140;
const NOT_ON_SERVER: &str = "email_mailbox_not_searched_on_server";
const NO_SERVER_SEARCH: &str = "Gmail's server search does not reach Trash and Spam: only the mail on this computer was searched.";

fn given(params: &Value, key: &str) -> String {
    text(params, key).split_whitespace().collect::<Vec<_>>().join(" ")
}

/// `%part%` for LIKE with `ESCAPE '\'`.
pub(crate) fn like(part: &str) -> Value {
    json!(format!("%{}%", part.trim().replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_")))
}

/// The call's conditions on `message m`, without the dates.
fn conditions(params: &Value, mailbox: Option<&Value>) -> (String, Vec<Value>) {
    let (mut sql, mut args) = (String::new(), Vec::new());
    let mut part = |columns: &[&str], value: String| {
        if !value.is_empty() {
            let any: Vec<String> = columns.iter().map(|c| format!("{c} LIKE ? ESCAPE '\\'")).collect();
            sql.push_str(&format!(" AND ({})", any.join(" OR ")));
            args.extend(columns.iter().map(|_| like(&value)));
        }
    };
    part(&["m.from_address", "m.from_name"], given(params, "from"));
    part(&["m.to_addresses", "m.cc_addresses"], given(params, "to"));
    part(&["m.subject"], given(params, "subject"));
    if let Some(words) = literal_fts_query(text(params, "words")) {
        sql.push_str(" AND m.id IN (SELECT rowid FROM message_fts WHERE message_fts MATCH ?)");
        args.push(json!(words));
    }
    if params["hasAttachment"] == json!(true) {
        sql.push_str(" AND m.has_attachments = 1");
    }
    if params["unread"] == json!(true) {
        sql.push_str(&format!(" AND {SEEN} = 0"));
    }
    if params["starred"] == json!(true) {
        sql.push_str(" AND EXISTS (SELECT 1 FROM message_mailbox f WHERE f.message_id = m.id AND f.is_flagged = 1)");
    }
    match mailbox {
        Some(id) => {
            sql.push_str(" AND EXISTS (SELECT 1 FROM message_mailbox b WHERE b.message_id = m.id AND b.mailbox_id = ?)");
            args.push(id.clone());
        }
        None => sql.push_str(
            " AND NOT EXISTS (SELECT 1 FROM message_mailbox b JOIN mailbox r ON r.id = b.mailbox_id WHERE b.message_id = m.id AND r.role IN ('trash', 'spam', 'drafts'))",
        ),
    }
    (sql, args)
}

/// Read or not: the inbox knows first, All Mail may lag behind it.
pub(crate) const SEEN: &str = "COALESCE((SELECT s.is_seen FROM message_mailbox s LEFT JOIN mailbox r ON r.id = s.mailbox_id WHERE s.message_id = m.id \
ORDER BY COALESCE(r.role, '') = 'inbox' DESC, s.is_seen DESC LIMIT 1), 1)";

const COLUMNS: &str = "m.id, m.account_id, m.thread_id, m.subject, m.from_name, m.from_address, m.to_addresses, m.snippet, m.has_attachments";

fn local(ctx: &Ctx, account: &Value, params: &Value, limit: usize) -> Result<Vec<Value>, MethodError> {
    let named = text(params, "mailbox").trim();
    let mailbox = match named.is_empty() {
        true => None,
        false => Some(scope::mailbox_of(ctx, account.as_i64().unwrap_or(0), named)?),
    };
    let (filter, args) = conditions(params, mailbox.as_ref());
    let (after, before) = (given(params, "after"), given(params, "before"));
    let args = [vec![account.clone()], args].concat();
    let mut dates = String::new();
    let mut dated = args.clone();
    for (sign, value) in [(">=", &after), ("<", &before)] {
        if !value.is_empty() {
            dates.push_str(&format!(" AND m.date {sign} ?"));
            dated.push(json!(value));
        }
    }
    dated.push(json!(limit + 1));
    let mut rows = db::query(ctx, &format!("SELECT {COLUMNS}, {SEEN} AS is_seen, m.date AS k FROM message m WHERE m.account_id = ? AND m.date <= {FUTURE}{filter}{dates} ORDER BY m.date DESC LIMIT ?"), dated)?;
    // A mail with an impossible date stands where it arrived (arrived.rs).
    let of = |column: &str| format!("(SELECT z.{column} FROM message_mailbox z WHERE z.message_id = m.id ORDER BY z.mailbox_id LIMIT 1)");
    let key = arrived::arrival(&of("mailbox_id"), &of("uid"));
    let odd = db::query(ctx, &format!("SELECT {COLUMNS}, {SEEN} AS is_seen, {key} AS k FROM message m WHERE m.account_id = ? AND m.date > {FUTURE}{filter} LIMIT 50"), args)?;
    rows.extend(odd.into_iter().filter(|r| (after.is_empty() || text(r, "k") >= after.as_str()) && (before.is_empty() || text(r, "k") < before.as_str())));
    Ok(rows)
}

/// Gmail's term for one mailbox. Core searches All Mail there, so a folder that
/// is not named in the query is not a condition at all. `None`: All Mail does not
/// hold this folder's mail.
pub(crate) fn gmail_place(role: &str, path: &str) -> Option<String> {
    match role {
        "trash" | "spam" => None,
        "inbox" | "sent" | "drafts" => Some(format!("in:{role}")),
        "starred" | "important" => Some(format!("is:{role}")),
        "all" | "archive" => Some(String::new()),
        _ => Some(format!("label:{}", path.to_lowercase().replace([' ', '/', '"', '(', ')'], "-"))),
    }
}

/// The same conditions in Gmail's search syntax.
fn gmail_query(params: &Value, place: &str) -> String {
    let quoted = |v: &str| format!("\"{}\"", v.replace('"', " "));
    let mut parts: Vec<String> = Vec::new();
    for (key, operator) in [("from", "from:"), ("to", "to:"), ("subject", "subject:")] {
        let value = given(params, key);
        if !value.is_empty() {
            parts.push(format!("{operator}{}", quoted(&value)));
        }
    }
    let words = given(params, "words");
    if !words.is_empty() {
        parts.push(words);
    }
    for (key, operator) in [("after", "after:"), ("before", "before:")] {
        let date: String = given(params, key).chars().take(10).collect();
        if !date.is_empty() {
            parts.push(format!("{operator}{}", date.replace('-', "/")));
        }
    }
    for (key, term) in [("hasAttachment", "has:attachment"), ("unread", "is:unread"), ("starred", "is:starred")] {
        if params[key] == json!(true) {
            parts.push(term.into());
        }
    }
    if !place.is_empty() {
        parts.push(place.into());
    }
    parts.join(" ")
}

fn on_server(ctx: &Ctx, account: &Value, params: &Value, limit: usize) -> Result<Vec<Value>, MethodError> {
    let id = &account["id"];
    let gmail = matches!(text(account, "provider"), "gmail" | "google");
    let named = Some(text(params, "mailbox")).filter(|m| !m.trim().is_empty());
    let mailbox = scope::mailbox_of(ctx, id.as_i64().unwrap_or(0), named.unwrap_or("inbox"))?;
    let mut place = String::new();
    if gmail && named.is_some() {
        let row = db::query(ctx, "SELECT role, path FROM mailbox WHERE id = ?", vec![mailbox.clone()])?;
        let row = row.first().cloned().unwrap_or_default();
        place = gmail_place(text(&row, "role"), text(&row, "path")).ok_or_else(|| MethodError::coded(NOT_ON_SERVER, NO_SERVER_SEARCH))?;
    }
    let one = ["words", "from", "to", "subject"].into_iter().map(|k| given(params, k)).find(|v| !v.is_empty());
    let query = if gmail { gmail_query(params, &place) } else { one.unwrap_or_default() };
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let found = invoke(ctx, "email_server_search", json!({ "accountId": id, "mailboxId": mailbox, "query": query, "limit": if gmail { limit } else { 100 } }))?;
    // The matches are on this computer now. Gmail knows word forms the search
    // here does not, so its matches are taken as they are.
    if !gmail {
        return local(ctx, id, params, limit);
    }
    let ids: Vec<Value> = found.as_array().into_iter().flatten().map(|m| m["id"].clone()).collect();
    match ids.is_empty() {
        true => Ok(Vec::new()),
        false => db::query(ctx, &format!("SELECT {COLUMNS}, {SEEN} AS is_seen, m.date AS k FROM message m WHERE m.id IN ({})", marks(ids.len())), ids),
    }
}

pub fn find_mail(ctx: &Ctx, params: Value) -> R {
    let limit = params.get("limit").and_then(Value::as_u64).map_or(DEFAULT_LIMIT, |n| n as usize);
    let ids: Vec<Value> = match params.get("accountId").and_then(Value::as_i64) {
        Some(id) => vec![json!(id)],
        None => scope::bound_accounts(ctx)?.unwrap_or_default().into_iter().map(|id| json!(id)).collect(),
    };
    let accounts = db::query(ctx, &format!("SELECT id, email, provider FROM account WHERE id IN ({}) ORDER BY id", marks(ids.len())), ids)?;
    let own = own_addresses(ctx)?;
    let server = params.get("server").and_then(Value::as_str).unwrap_or("auto");
    let mut rows: Vec<Value> = Vec::new();
    let mut errors = Vec::new();
    if server != "always" {
        for account in &accounts {
            match local(ctx, &account["id"], &params, limit) {
                Ok(found) => rows.extend(found),
                // One account may not have the folder another one has.
                Err(e) if e.code.as_deref() == Some(scope::MAILBOX_NOT_FOUND) && accounts.len() > 1 => {
                    errors.push(json!({ "account": account["email"], "error": e.message }))
                }
                Err(e) => return Err(e),
            }
        }
    }
    let asks = ["words", "from", "to", "subject"].iter().any(|k| !given(&params, k).is_empty());
    let ask_server = server == "always" || (server == "auto" && rows.is_empty() && asks);
    if ask_server {
        for account in &accounts {
            match on_server(ctx, account, &params, limit) {
                Ok(found) => rows.extend(found),
                Err(e) => {
                    if server == "always" && e.code.as_deref() == Some(NOT_ON_SERVER) {
                        rows.extend(local(ctx, &account["id"], &params, limit)?);
                    }
                    errors.push(json!({ "account": account["email"], "error": e.message }))
                }
            }
        }
    }
    rows.sort_by(|a, b| text(b, "k").cmp(text(a, "k")));
    let more = rows.len() > limit;
    rows.truncate(limit);
    // The mails that are read below say it better, and need the room.
    let (snippet, snippets) = if params.get("read").is_some() { (SNIPPET / 2, 2_500) } else { (SNIPPET, 7_000) };
    let messages: Vec<Value> = rows
        .iter()
        .map(|r| {
            let from = text(r, "from_address").to_lowercase();
            let sent = own.contains(&from);
            let mut row = json!({
                "id": r["id"], "threadId": r["thread_id"], "accountId": r["account_id"], "date": text(r, "k").chars().take(16).collect::<String>(),
                "from": match text(r, "from_name") { "" => from.clone(), name => format!("{name} <{from}>") },
                "subject": r["subject"], "snippet": cut_bytes(&cut(&arrived::tidy(text(r, "snippet")).replace('\n', " "), snippet).0, snippets / limit.max(1)).0,
                "unread": r["is_seen"] == json!(0), "hasAttachments": r["has_attachments"] != json!(0),
            });
            if sent {
                row["to"] = json!(crate::read::address_list(r, "to_addresses").join(", "));
            }
            row
        })
        .collect();
    let accounts: Vec<Value> = accounts.iter().map(|a| json!({ "id": a["id"], "email": a["email"] })).collect();
    let read = crate::read::read_first(ctx, &params, &messages, "id", json!(messages).to_string().len() + 500)?;
    Ok(json!({ "messages": messages, "read": read, "more": more, "askedServer": ask_server, "accounts": accounts, "errors": errors }))
}
