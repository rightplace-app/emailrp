//! What waits for an answer, who fills the inbox, and tidying many messages in
//! one step after the person has seen what it would touch.

use crate::{arrived::FUTURE, db, field, invoke, literal_fts_query, read::{cut, marks, own_addresses, text}, scope, R};
use rp_applet_guest::{now_ms, Ctx, MethodError};
use serde_json::{json, Map, Value};

/// Conversations looked at per account, newest first.
const SCAN: i64 = 600;
/// Messages changed by one call.
const MAX_TIDY: usize = 500;
const BATCH: usize = 100;
const BUDGET_MS: f64 = 90_000.0;

fn since(days: f64) -> String {
    format!("strftime('%Y-%m-%dT%H:%M:%S', 'now', '-{} minutes')", (days * 1440.0).round() as i64)
}

fn days(params: &Value, key: &str, fallback: f64) -> f64 {
    params.get(key).and_then(Value::as_f64).unwrap_or(fallback)
}

fn accounts(ctx: &Ctx, params: &Value) -> Result<Vec<i64>, MethodError> {
    Ok(match params.get("accountId").and_then(Value::as_i64) {
        Some(id) => vec![id],
        None => scope::bound_accounts(ctx)?.unwrap_or_default(),
    })
}

const NOBODY: [&str; 6] = ["noreply", "no-reply", "no_reply", "donotreply", "do-not-reply", "mailer-daemon"];

/// Which of `addresses` (lower case) the person has written to from `account`.
/// The best sign that a sender is somebody, not a mailing: Core's category says
/// "person" for most bulk mail.
fn written_to(ctx: &Ctx, account: i64, addresses: Vec<String>) -> Result<Vec<String>, MethodError> {
    let mut addresses = addresses;
    addresses.sort();
    addresses.dedup();
    let mut found = Vec::new();
    // (`json_each` is not open to the mail queries.)
    for some in addresses.chunks(300) {
        let sql = format!(
            "WITH sent(t) AS MATERIALIZED (SELECT DISTINCT lower(m.to_addresses) FROM message_mailbox x CROSS JOIN message m ON m.id = x.message_id \
WHERE x.mailbox_id IN (SELECT id FROM mailbox WHERE account_id = ? AND role = 'sent') AND m.to_addresses IS NOT NULL), \
asked(address) AS (VALUES {}) \
SELECT address FROM asked WHERE EXISTS (SELECT 1 FROM sent WHERE instr(t, '\"' || address || '\"') OR instr(t, '<' || address || '>'))",
            vec!["(?)"; some.len()].join(",")
        );
        let args = [vec![json!(account)], some.iter().map(|a| json!(a)).collect()].concat();
        found.extend(db::query(ctx, &sql, args)?.iter().map(|r| text(r, "address").to_owned()));
    }
    Ok(found)
}

/// Conversations whose last mail waits: for the person (`needsReply`) or for
/// the others (`noAnswer`).
pub fn list_waiting(ctx: &Ctx, params: Value) -> R {
    let mine = params["waitingFor"] != json!("others");
    let limit = params.get("limit").and_then(Value::as_u64).unwrap_or(20) as usize;
    let within = days(&params, "withinDays", 30.0);
    let older = days(&params, "olderThanDays", if mine { 0.0 } else { 3.0 });
    let everyone = params["everyone"] == json!(true);
    let own = own_addresses(ctx)?;
    let mut out: Vec<Value> = Vec::new();
    let mut left_out = 0;
    for account in accounts(ctx, &params)? {
        let sql = format!(
            "WITH box AS (SELECT tm.thread_id FROM thread_mailbox tm WHERE tm.mailbox_id IN (SELECT id FROM mailbox WHERE account_id = ?1 AND role = ?2) \
AND tm.latest_date >= {from} AND tm.latest_date <= {FUTURE} ORDER BY tm.latest_date DESC LIMIT {SCAN}), \
last AS (SELECT (SELECT m.id FROM message m WHERE m.thread_id = box.thread_id AND m.date <= {FUTURE} \
AND NOT EXISTS (SELECT 1 FROM message_mailbox x JOIN mailbox b ON b.id = x.mailbox_id WHERE x.message_id = m.id AND b.role IN ('drafts', 'trash', 'spam')) \
ORDER BY m.date DESC LIMIT 1) AS id FROM box) \
SELECT m.id, m.thread_id, m.account_id, a.email AS account, m.subject, m.from_name, m.from_address, m.to_addresses, m.date, m.snippet, m.category, \
CAST(julianday('now') - julianday(m.date) AS INTEGER) AS waited, \
EXISTS (SELECT 1 FROM message_mailbox x WHERE x.message_id = m.id AND x.is_answered = 1) AS answered \
FROM last CROSS JOIN message m ON m.id = last.id JOIN account a ON a.id = m.account_id \
WHERE m.date >= {from} AND m.date <= {to}",
            from = since(within),
            to = since(older),
        );
        let rows = db::query(ctx, &sql, vec![json!(account), json!(if mine { "inbox" } else { "sent" })])?;
        let known = match mine {
            true => written_to(ctx, account, rows.iter().map(|r| text(r, "from_address").trim().to_lowercase()).collect())?,
            false => Vec::new(),
        };
        for row in rows {
            let from = text(&row, "from_address").trim().to_lowercase();
            let to: Vec<String> = crate::read::address_list(&row, "to_addresses");
            let sent_by_me = own.contains(&from);
            let real = |a: &str| !NOBODY.iter().any(|n| a.to_lowercase().contains(n));
            let you_wrote = known.contains(&from);
            let waits = if mine {
                let waits = !sent_by_me && row["answered"] == json!(0) && (you_wrote || (text(&row, "category") == "person" && real(&from)));
                left_out += i64::from(waits && !you_wrote && !everyone);
                waits && (you_wrote || everyone)
            } else {
                sent_by_me && to.iter().any(|a| real(a) && !own.iter().any(|o| a.to_lowercase().contains(o.as_str())))
            };
            if waits {
                out.push(json!({
                    "threadId": row["thread_id"], "messageId": row["id"], "accountId": row["account_id"], "account": row["account"],
                    "subject": row["subject"], "fromName": row["from_name"], "fromAddress": row["from_address"], "to": to,
                    "toYou": to.iter().any(|a| own.iter().any(|o| a.to_lowercase().contains(o.as_str()))),
                    "youWroteBefore": you_wrote || !mine, "date": row["date"], "daysWaiting": row["waited"],
                    "snippet": cut(text(&row, "snippet"), 200).0,
                }));
            }
        }
    }
    out.sort_by(|a, b| text(b, "date").cmp(text(a, "date")));
    let total = out.len();
    out.truncate(limit);
    let read = crate::read::read_first(ctx, &params, &out, "messageId", json!(out).to_string().len() + 200)?;
    Ok(json!({ "conversations": out, "read": read, "total": total, "fromStrangers": left_out }))
}

/// Who writes into the inbox, most mail first.
pub fn list_senders(ctx: &Ctx, params: Value) -> R {
    let limit = params.get("limit").and_then(Value::as_i64).unwrap_or(30);
    let within = days(&params, "withinDays", 90.0);
    let category = text(&params, "category").to_owned();
    let strangers = params["neverWrittenTo"] == json!(true);
    let mut out: Vec<Value> = Vec::new();
    for account in accounts(ctx, &params)? {
        // MAX(date) makes SQLite take the bare columns from the newest row.
        let sql = format!(
            "SELECT lower(m.from_address) AS address, m.from_name, m.id, m.subject, MAX(m.date) AS last_date, COUNT(*) AS n, SUM(x.is_seen = 0) AS unread, a.email AS account \
FROM message m CROSS JOIN message_mailbox x ON x.message_id = m.id CROSS JOIN account a ON a.id = m.account_id \
WHERE m.account_id = ?1 AND m.date >= {} AND m.date <= {FUTURE} AND x.mailbox_id IN (SELECT id FROM mailbox WHERE account_id = ?1 AND role = 'inbox') \
AND (?2 = '' OR m.category = ?2) AND m.from_address IS NOT NULL GROUP BY lower(m.from_address) ORDER BY n DESC, last_date DESC LIMIT ?3",
            since(within)
        );
        // More than asked for: the ones the person writes to may be left out.
        let rows = db::query(ctx, &sql, vec![json!(account), json!(category), json!(limit + 200)])?;
        let known = written_to(ctx, account, rows.iter().map(|r| text(r, "address").to_owned()).collect())?;
        for row in rows {
            let you_wrote = known.iter().any(|a| a == text(&row, "address"));
            if you_wrote && strangers {
                continue;
            }
            out.push(json!({
                "youWroteTo": you_wrote,
                "address": row["address"], "name": row["from_name"], "accountId": account, "account": row["account"], "messages": row["n"],
                "unread": row["unread"], "lastDate": row["last_date"], "newestMessageId": row["id"], "newestSubject": row["subject"],
            }));
        }
    }
    out.sort_by(|a, b| b["messages"].as_i64().cmp(&a["messages"].as_i64()));
    out.truncate(limit.max(0) as usize);
    Ok(json!({ "senders": out }))
}

// ── tidyMail ──────────────────────────────────────────────────────────────

/// The conditions of the call as SQL over `message m` and its row `x` in the
/// mailbox, and how many of them narrow the mailbox.
fn conditions(params: &Value) -> (String, Vec<Value>, usize) {
    let mut sql = String::new();
    let mut args = Vec::new();
    let like = |v: &str| json!(format!("%{}%", v.trim().to_lowercase().replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_")));
    let mut narrow = 0;
    let given = |key: &str| Some(text(params, key).trim().to_owned()).filter(|v| !v.is_empty());
    if let Some(from) = given("from") {
        sql.push_str(" AND (lower(m.from_address) LIKE ? ESCAPE '\\' OR lower(COALESCE(m.from_name, '')) LIKE ? ESCAPE '\\')");
        args.extend([like(&from), like(&from)]);
        narrow += 1;
    }
    if let Some(senders) = params.get("senders").and_then(Value::as_array).filter(|s| !s.is_empty()) {
        sql.push_str(&format!(" AND lower(m.from_address) IN ({})", marks(senders.len())));
        args.extend(senders.iter().map(|s| json!(s.as_str().unwrap_or("").trim().to_lowercase())));
        narrow += 1;
    }
    if let Some(subject) = given("subject") {
        sql.push_str(" AND lower(COALESCE(m.subject, '')) LIKE ? ESCAPE '\\'");
        args.push(like(&subject));
        narrow += 1;
    }
    if let Some(words) = given("text").and_then(|t| literal_fts_query(&t)) {
        sql.push_str(" AND m.id IN (SELECT rowid FROM message_fts WHERE message_fts MATCH ?)");
        args.push(json!(words));
        narrow += 1;
    }
    if let Some(category) = given("category") {
        sql.push_str(" AND m.category = ?");
        args.push(json!(category));
        narrow += 1;
    }
    if let Some(days) = params.get("olderThanDays").and_then(Value::as_f64) {
        sql.push_str(&format!(" AND m.date < {}", since(days)));
        narrow += 1;
    }
    if let Some(days) = params.get("newerThanDays").and_then(Value::as_f64) {
        sql.push_str(&format!(" AND m.date >= {}", since(days)));
        narrow += 1;
    }
    if let Some(ids) = params.get("messageIds").and_then(Value::as_array).filter(|ids| !ids.is_empty()) {
        sql.push_str(&format!(" AND m.id IN ({})", marks(ids.len())));
        args.extend(ids.iter().cloned());
        narrow += 1;
    }
    if let Some(unread) = params.get("unread").and_then(Value::as_bool) {
        sql.push_str(if unread { " AND x.is_seen = 0" } else { " AND x.is_seen = 1" });
    }
    (sql, args, narrow)
}

/// Archive, bin, mark or tag every message of one mailbox that matches. Without
/// `apply` it only says what it would touch.
pub fn tidy_mail(ctx: &Ctx, params: Value) -> R {
    let started = now_ms();
    let action = text(&params, "action").to_owned();
    let (account, mailbox) = (field(&params, "accountId"), field(&params, "mailboxId"));
    let removes = action == "archive" || action == "trash";
    let (mut filter, args, narrow) = conditions(&params);
    if removes && narrow == 0 {
        return Err(MethodError::coded("EMAIL_TIDY_TOO_WIDE", format!("\"{action}\" needs a condition: from, senders, subject, text, category, olderThanDays, newerThanDays or messageIds.")));
    }
    if removes {
        let role = db::query(ctx, "SELECT role FROM mailbox WHERE id = ?", vec![mailbox.clone()])?;
        let role = role.first().map(|r| text(r, "role").to_owned()).unwrap_or_default();
        if role == action || (action == "archive" && role == "all") {
            return Err(MethodError::coded("EMAIL_BAD_REQUEST", format!("The mail in this mailbox ({role}) is already out of the inbox; name the mailbox to {action} from.")));
        }
    }
    // A message that is already as asked is not counted.
    filter.push_str(match action.as_str() {
        "markRead" => " AND x.is_seen = 0",
        "markUnread" => " AND x.is_seen = 1",
        "star" => " AND x.is_flagged = 0",
        "unstar" => " AND x.is_flagged = 1",
        _ => "",
    });
    let source = "FROM message_mailbox x CROSS JOIN message m ON m.id = x.message_id WHERE x.mailbox_id = ?";
    let bound = |more: &[Value]| [vec![mailbox.clone()], args.clone(), more.to_vec()].concat();
    let keep = removes && params["includeStarred"] != json!(true);
    let starred = if keep { " AND x.is_flagged = 0" } else { "" };
    let count = db::query(
        ctx,
        &format!("SELECT COUNT(*) AS n, SUM(x.is_flagged) AS starred, SUM(x.is_seen = 0) AS unread, SUM(m.category = 'person') AS people {source}{filter}"),
        bound(&[]),
    )?;
    let number = |key: &str| count.first().and_then(|r| r[key].as_i64()).unwrap_or(0);
    let kept = if keep { number("starred") } else { 0 };
    let matched = number("n") - kept;
    let order = "ORDER BY m.date DESC, m.id DESC";
    let sample = db::query(ctx, &format!("SELECT m.id, m.subject, m.from_name, m.from_address, m.date {source}{filter}{starred} {order} LIMIT 10"), bound(&[]))?;
    let mut out = Map::new();
    out.insert("action".into(), json!(action));
    out.insert("matched".into(), json!(matched));
    out.insert("unread".into(), json!(number("unread")));
    out.insert("fromPeople".into(), json!(number("people")));
    out.insert("starredKept".into(), json!(kept));
    out.insert("sample".into(), Value::Array(sample.iter().map(|r| json!({ "id": r["id"], "subject": r["subject"], "fromName": r["from_name"], "fromAddress": r["from_address"], "date": r["date"] })).collect()));

    let mut done: Vec<Value> = Vec::new();
    if params["apply"] == json!(true) {
        match params.get("expected").and_then(Value::as_i64) {
            None => return Err(MethodError::coded("EMAIL_TIDY_NOT_CONFIRMED", format!("{matched} messages match. Show them to the person, then call again with `expected`: {matched}."))),
            Some(expected) if matched > expected => {
                return Err(MethodError::coded("EMAIL_TIDY_CHANGED", format!("{matched} messages match now, more than the {expected} that were confirmed. Look again without `apply`.")))
            }
            Some(_) => {}
        }
        let rows = db::query(ctx, &format!("SELECT m.id {source}{filter}{starred} {order} LIMIT {MAX_TIDY}"), bound(&[]))?;
        let ids: Vec<Value> = rows.iter().map(|r| r["id"].clone()).collect();
        for batch in ids.chunks(BATCH) {
            if now_ms() - started > BUDGET_MS {
                break;
            }
            act(ctx, &action, &account, &mailbox, batch, text(&params, "tag")).map_err(|e| {
                MethodError::coded("EMAIL_TIDY_STOPPED", format!("{} of {matched} messages were done, then: {}", done.len(), e.message))
            })?;
            done.extend(batch.iter().cloned());
        }
    }
    out.insert("applied".into(), json!(done.len()));
    out.insert("remaining".into(), json!(matched - done.len() as i64));
    out.insert("messageIds".into(), Value::Array(done));
    Ok(Value::Object(out))
}

fn act(ctx: &Ctx, action: &str, account: &Value, mailbox: &Value, ids: &[Value], tag: &str) -> Result<(), MethodError> {
    let flag = |key: &str, on: bool| {
        let mut input = json!({ "messageIds": ids, "mailboxId": mailbox });
        input[key] = json!(on);
        invoke(ctx, "email_set_flags", json!({ "input": input }))
    };
    match action {
        "archive" => ctx.op("mail.archiveMessages", json!({ "messageIds": ids, "mailboxId": mailbox })).map_err(MethodError::from),
        "trash" => {
            let bin = scope::mailbox_of(ctx, account.as_i64().unwrap_or(0), "trash")?;
            invoke(ctx, "email_move_messages", json!({ "input": { "messageIds": ids, "fromMailboxId": mailbox, "toMailboxId": bin } }))
        }
        "markRead" => flag("isSeen", true),
        "markUnread" => flag("isSeen", false),
        "star" => flag("isFlagged", true),
        "unstar" => flag("isFlagged", false),
        _ => {
            if tag.trim().is_empty() {
                return Err(MethodError::coded("EMAIL_BAD_REQUEST", "The action \"tag\" needs `tag`, the tag's name."));
            }
            let made = crate::create_tag(ctx, json!({ "input": { "accountId": account, "name": tag.trim(), "color": null } }))?;
            crate::tag_messages(ctx, json!({ "input": { "messageIds": ids, "tagId": made["id"] } }))
        }
    }
    .map(|_| ())
}
