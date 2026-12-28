//! The table view of a mailbox: conversations filtered, sorted and searched
//! over the whole mailbox (not the loaded page), with the user's own columns.
//!
//! Mail stays in Core's mail store, read through `mail.dbQuery`. The user's
//! columns and their values are the Applet's own data in its Resource database
//! `fields`, which syncs with the Resource. Account, thread and message row
//! ids are local to one device, so a value names its conversation by the
//! account's address and the mail's own identity: Gmail's thread id, or for
//! other providers the Message-ID of one of the thread's messages.

use std::collections::{BTreeMap, HashMap, HashSet};

use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Map, Value};

use crate::{db, literal_fts_query};

type R = Result<Value, MethodError>;

const FIELDS_DB: &str = "fields";
const SCHEMA: &str = "CREATE TABLE table_columns (\
id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', type TEXT NOT NULL DEFAULT 'text', \
options_json TEXT, format_json TEXT, sort_order REAL NOT NULL DEFAULT 0, \
created_at INTEGER NOT NULL DEFAULT 0);\
CREATE TABLE cell_values (\
id TEXT PRIMARY KEY, column_id TEXT NOT NULL DEFAULT '', account TEXT NOT NULL DEFAULT '', \
conversation TEXT NOT NULL DEFAULT '', value TEXT, updated_at INTEGER NOT NULL DEFAULT 0);\
CREATE INDEX idx_cell_values_column ON cell_values(column_id, account);\
CREATE INDEX idx_cell_values_conversation ON cell_values(account, conversation);";

const COLUMN_TYPES: &[&str] = &["text", "textarea", "number", "date", "datetime", "color", "select", "boolean"];
/// Custom column ids carry this prefix, so they never meet a built-in one.
const COLUMN_PREFIX: &str = "c_";
const DEFAULT_LIMIT: i64 = 100;
/// Bound values per `IN (...)` list; also keeps each read under the row cap.
const CHUNK: usize = 400;
const THREAD_CHUNK: usize = 20;
/// The first message a reply's References names.
const ROOT: &str = "substr(\"references\", 1, instr(\"references\" || ' ', ' ') - 1)";

pub const NEEDS_APPLET: &str = "EMAIL_TABLE_NEEDS_APPLET";
pub const UNKNOWN_COLUMN: &str = "EMAIL_TABLE_UNKNOWN_COLUMN";
pub const INVALID_VALUE: &str = "EMAIL_TABLE_INVALID_VALUE";

// ── the Applet's own database ────────────────────────────────────────────

pub(crate) fn bound(ctx: &Ctx) -> bool {
    ctx.resource_id.as_deref().is_some_and(|id| !id.is_empty())
}

fn require_bound(ctx: &Ctx) -> Result<(), MethodError> {
    if bound(ctx) {
        return Ok(());
    }
    Err(MethodError::coded(NEEDS_APPLET, "Call this method for an Email Applet: its columns belong to it."))
}

/// `002` is the synced account list (`accounts.rs`).
pub(crate) fn migrate(ctx: &Ctx) -> Result<(), MethodError> {
    let migrations = json!([{ "id": "001", "sql": SCHEMA }, { "id": "002", "sql": crate::accounts::SCHEMA }]);
    ctx.op("resourceDb.migrate", json!({ "database": FIELDS_DB, "migrations": migrations }))?;
    Ok(())
}

pub(crate) fn fields(ctx: &Ctx, sql: &str, params: Value) -> Result<Vec<Value>, MethodError> {
    match ctx.op("resourceDb.query", json!({ "database": FIELDS_DB, "sql": sql, "params": params }))? {
        Value::Array(rows) => Ok(rows),
        _ => Err(MethodError::new("The Applet's database returned no rows")),
    }
}

pub(crate) fn write(ctx: &Ctx, statements: Vec<Value>) -> Result<(), MethodError> {
    ctx.op("resourceDb.batch", json!({ "database": FIELDS_DB, "statements": statements }))?;
    Ok(())
}

fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or("")
}

fn parsed(v: &Value, key: &str) -> Value {
    v.get(key).and_then(Value::as_str).and_then(|t| serde_json::from_str(t).ok()).unwrap_or(Value::Null)
}

// ── columns ──────────────────────────────────────────────────────────────

fn map_column(r: &Value) -> Value {
    let options = match parsed(r, "options_json") {
        Value::Array(items) => Value::Array(items),
        _ => json!([]),
    };
    json!({ "id": r["id"], "name": r["name"], "type": r["type"], "options": options, "numberFormat": parsed(r, "format_json") })
}

fn columns(ctx: &Ctx) -> Result<Vec<Value>, MethodError> {
    if !bound(ctx) {
        return Ok(Vec::new());
    }
    migrate(ctx)?;
    let rows = fields(
        ctx,
        "SELECT id, name, type, options_json, format_json FROM table_columns ORDER BY sort_order, created_at, id",
        json!([]),
    )?;
    Ok(rows.iter().map(map_column).collect())
}

pub fn list_columns(ctx: &Ctx, _: Value) -> R {
    Ok(Value::Array(columns(ctx)?))
}

/// Create a column (no `id`), or change the given fields of an existing one.
pub fn save_column(ctx: &Ctx, params: Value) -> R {
    require_bound(ctx)?;
    let existing = columns(ctx)?;
    let id = text(&params, "id");
    let current = existing.iter().find(|c| text(c, "id") == id);
    if !id.is_empty() && current.is_none() {
        return Err(MethodError::coded(UNKNOWN_COLUMN, "This Email Applet has no such column."));
    }
    let pick = |key: &str| match params.get(key) {
        Some(v) if !v.is_null() => v.clone(),
        _ => current.map(|c| c[key].clone()).unwrap_or(Value::Null),
    };
    let name = pick("name").as_str().unwrap_or("").trim().to_owned();
    if name.is_empty() {
        return Err(MethodError::coded(INVALID_VALUE, "A column needs a name."));
    }
    let kind = pick("type").as_str().unwrap_or("text").to_owned();
    if !COLUMN_TYPES.contains(&kind.as_str()) {
        return Err(MethodError::coded(INVALID_VALUE, format!("Unknown column type {kind}.")));
    }
    let mut options: Vec<String> = Vec::new();
    for option in pick("options").as_array().into_iter().flatten().filter_map(Value::as_str).map(str::trim) {
        if !option.is_empty() && !options.iter().any(|o| o == option) {
            options.push(option.to_owned());
        }
    }
    let format = pick("numberFormat");
    let format_json = if format.is_object() { Value::String(format.to_string()) } else { Value::Null };
    let options_json = Value::String(json!(options).to_string());
    let now = rp_applet_guest::now_ms() as i64;
    let id = if id.is_empty() { new_column_id(now, &existing) } else { id.to_owned() };
    let statement = if current.is_some() {
        json!({ "sql": "UPDATE table_columns SET name = ?, type = ?, options_json = ?, format_json = ? WHERE id = ?",
                "params": [name, kind, options_json, format_json, id] })
    } else {
        json!({ "sql": "INSERT INTO table_columns (id, name, type, options_json, format_json, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                "params": [id, name, kind, options_json, format_json, now, now] })
    };
    write(ctx, vec![statement])?;
    Ok(json!({ "id": id, "name": name, "type": kind, "options": options, "numberFormat": if format.is_object() { format } else { Value::Null } }))
}

/// The creation time in milliseconds: unique in this Applet. Two devices would
/// have to add a column in the same millisecond to meet.
fn new_column_id(now: i64, existing: &[Value]) -> String {
    let mut n = now;
    loop {
        let id = format!("{COLUMN_PREFIX}{n:x}");
        if !existing.iter().any(|c| text(c, "id") == id) {
            return id;
        }
        n += 1;
    }
}

pub fn delete_column(ctx: &Ctx, params: Value) -> R {
    require_bound(ctx)?;
    migrate(ctx)?;
    let id = text(&params, "id");
    write(ctx, vec![
        json!({ "sql": "DELETE FROM cell_values WHERE column_id = ?", "params": [id] }),
        json!({ "sql": "DELETE FROM table_columns WHERE id = ?", "params": [id] }),
    ])?;
    Ok(Value::Null)
}

// ── conversations and their values ───────────────────────────────────────

fn marks(n: usize) -> String {
    vec!["?"; n].join(",")
}

/// The keys a value of each thread may be stored under, the one to write first.
///
/// Outside Gmail these are the thread's messages, those this device does not
/// have included: a reply names them in its headers. The conversation's first
/// message comes first, so two devices that hold different parts of it write
/// the same row.
fn conversation_keys(ctx: &Ctx, thread_ids: &[i64]) -> Result<HashMap<i64, Vec<String>>, MethodError> {
    let mut out: HashMap<i64, Vec<String>> = HashMap::new();
    let mut plain: Vec<i64> = Vec::new();
    for chunk in thread_ids.chunks(CHUNK) {
        let sql = format!("SELECT id, gmail_thread_id FROM thread WHERE id IN ({})", marks(chunk.len()));
        for row in db::query(ctx, &sql, chunk.iter().map(|id| json!(id)).collect())? {
            let Some(id) = row["id"].as_i64() else { continue };
            match row["gmail_thread_id"].as_str().filter(|g| !g.is_empty()) {
                Some(g) => { out.insert(id, vec![format!("g:{g}")]); }
                None => plain.push(id),
            }
        }
    }
    for chunk in plain.chunks(THREAD_CHUNK) {
        let sql = format!(
            "SELECT thread_id, message_id, in_reply_to, \"references\" FROM message WHERE thread_id IN ({}) AND message_id IS NOT NULL AND message_id <> '' ORDER BY date, message_id LIMIT 1000",
            marks(chunk.len())
        );
        let mut seen: HashSet<(i64, String)> = HashSet::new();
        for row in db::query(ctx, &sql, chunk.iter().map(|id| json!(id)).collect())? {
            let Some(id) = row["thread_id"].as_i64() else { continue };
            let named = text(&row, "references").split_whitespace().chain(text(&row, "in_reply_to").split_whitespace());
            for message in named.filter(|m| m.starts_with('<')).chain([text(&row, "message_id")]) {
                if seen.insert((id, message.to_owned())) {
                    out.entry(id).or_default().push(format!("m:{message}"));
                }
            }
        }
    }
    Ok(out)
}

/// `{ thread id: { column id: value } }` for the threads of one page.
///
/// Two devices may each have stored a value under another message of the same
/// thread: the newest row decides, an emptied one included.
fn values_of(ctx: &Ctx, account: &str, thread_ids: &[i64]) -> Result<HashMap<i64, Map<String, Value>>, MethodError> {
    let mut out: HashMap<i64, Map<String, Value>> = HashMap::new();
    if thread_ids.is_empty() {
        return Ok(out);
    }
    let keys = conversation_keys(ctx, thread_ids)?;
    // Replies whose first message is not here can be separate threads of one
    // conversation: each shows its value.
    let mut owner: HashMap<&str, Vec<i64>> = HashMap::new();
    for (id, list) in &keys {
        for key in list {
            owner.entry(key).or_default().push(*id);
        }
    }
    let all: Vec<&str> = owner.keys().copied().collect();
    let rows = fields(
        ctx,
        "SELECT column_id, conversation, value FROM cell_values WHERE account = ? AND conversation IN (SELECT value FROM json_each(?)) ORDER BY updated_at, conversation",
        json!([account, json!(all).to_string()]),
    )?;
    for row in rows {
        for id in owner.get(text(&row, "conversation")).into_iter().flatten() {
            let values = out.entry(*id).or_default();
            if row["value"].is_null() {
                values.remove(text(&row, "column_id"));
            } else {
                values.insert(text(&row, "column_id").to_owned(), row["value"].clone());
            }
        }
    }
    Ok(out)
}

/// The value of one column for each of this device's threads that has one, as
/// `(thread id, value)`; the newest stored row decides, as in `values_of`.
fn column_values(ctx: &Ctx, column_id: &str, account: &str, account_id: i64) -> Result<Vec<(i64, String)>, MethodError> {
    let rows = fields(
        ctx,
        "SELECT conversation, value FROM cell_values WHERE column_id = ? AND account = ? ORDER BY updated_at, conversation",
        json!([column_id, account]),
    )?;
    let conversations: Vec<&str> = rows.iter().map(|r| text(r, "conversation")).collect();
    let threads = threads_of(ctx, account_id, &conversations)?;
    let mut current: BTreeMap<i64, Option<&str>> = BTreeMap::new();
    for row in &rows {
        for id in threads.get(text(row, "conversation")).into_iter().flatten() {
            current.insert(*id, row["value"].as_str());
        }
    }
    Ok(current.into_iter().rev().filter_map(|(id, value)| Some((id, value?.to_owned()))).collect())
}

/// This device's threads of each conversation it has.
fn threads_of(ctx: &Ctx, account_id: i64, conversations: &[&str]) -> Result<HashMap<String, Vec<i64>>, MethodError> {
    let mut found: HashMap<String, Vec<i64>> = HashMap::new();
    let mut find = |prefix: &str, ids: &[&str], sql_head: &str, tail: &str| -> Result<(), MethodError> {
        for chunk in ids.chunks(CHUNK) {
            let mut args = vec![json!(account_id)];
            args.extend(chunk.iter().map(|k| json!(k)));
            for row in db::query(ctx, &format!("{sql_head} ({}) {tail} LIMIT 1000", marks(chunk.len())), args)? {
                if let (Some(id), Some(k)) = (row["thread_id"].as_i64(), row["k"].as_str()) {
                    let threads = found.entry(format!("{prefix}{k}")).or_default();
                    if !threads.contains(&id) {
                        threads.push(id);
                    }
                }
            }
        }
        Ok(())
    };
    let gmail: Vec<&str> = conversations.iter().filter_map(|c| c.strip_prefix("g:")).collect();
    find("g:", &gmail, "SELECT id AS thread_id, gmail_thread_id AS k FROM thread WHERE account_id = ? AND gmail_thread_id IN", "")?;
    let messages: Vec<&str> = conversations.iter().filter_map(|c| c.strip_prefix("m:")).collect();
    find("m:", &messages, "SELECT thread_id, message_id AS k FROM message WHERE account_id = ? AND message_id IN", "")?;
    // The message itself is not on this device: its replies name it, a direct
    // one in In-Reply-To, a later one at the start of its References.
    find("m:", &messages, "SELECT thread_id, in_reply_to AS k FROM message WHERE account_id = ? AND in_reply_to IN", "GROUP BY 1, 2")?;
    find(
        "m:",
        &messages,
        &format!("SELECT thread_id, {ROOT} AS k FROM message WHERE account_id = ? AND \"references\" <> '' AND {ROOT} IN"),
        "GROUP BY 1, 2",
    )?;
    Ok(found)
}

fn stored_value(kind: &str, value: &Value) -> Result<Option<String>, MethodError> {
    let invalid = |what: &str| Err(MethodError::coded(INVALID_VALUE, what.to_owned()));
    let as_text = match value {
        Value::Null => return Ok(None),
        Value::String(s) => s.clone(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.to_string(),
        _ => return invalid("A cell holds text, a number or yes/no."),
    };
    if as_text.trim().is_empty() {
        return Ok(None);
    }
    match kind {
        "number" => match as_text.trim().parse::<f64>() {
            Ok(n) if n.is_finite() => Ok(Some(as_text.trim().to_owned())),
            _ => invalid("This column holds numbers."),
        },
        "boolean" => match as_text.trim().to_lowercase().as_str() {
            "true" | "yes" | "1" => Ok(Some("true".into())),
            "false" | "no" | "0" => Ok(None),
            _ => invalid("This column holds yes or no."),
        },
        _ => Ok(Some(as_text)),
    }
}

pub fn set_value(ctx: &Ctx, params: Value) -> R {
    require_bound(ctx)?;
    let column_id = text(&params, "columnId").to_owned();
    let list = columns(ctx)?;
    let Some(column) = list.iter().find(|c| text(c, "id") == column_id) else {
        return Err(MethodError::coded(UNKNOWN_COLUMN, "This Email Applet has no such column."));
    };
    let value = stored_value(text(column, "type"), &params["value"])?;
    let thread_id = params["threadId"].as_i64().unwrap_or(0);
    let rows = db::query(
        ctx,
        "SELECT a.email FROM thread t JOIN account a ON a.id = t.account_id WHERE t.id = ?",
        vec![json!(thread_id)],
    )?;
    let account = rows.first().map(|r| text(r, "email").trim().to_lowercase()).unwrap_or_default();
    let keys = conversation_keys(ctx, &[thread_id])?.remove(&thread_id).unwrap_or_default();
    let Some(first) = keys.first() else {
        return Err(MethodError::coded(INVALID_VALUE, "This conversation has no identity to keep a value under."));
    };
    let now = rp_applet_guest::now_ms() as i64;
    // A value another device wrote may sit under another message of the thread:
    // every row of this cell takes the new value, so no older one comes back.
    let keys = json!(keys).to_string();
    let stored = fields(
        ctx,
        "SELECT id FROM cell_values WHERE column_id = ? AND account = ? AND conversation IN (SELECT value FROM json_each(?)) LIMIT 1",
        json!([column_id, account, keys]),
    )?;
    if !stored.is_empty() {
        write(ctx, vec![json!({
            "sql": "UPDATE cell_values SET value = ?, updated_at = ? WHERE column_id = ? AND account = ? AND conversation IN (SELECT value FROM json_each(?))",
            "params": [value, now, column_id, account, keys]
        })])?;
    } else if value.is_some() {
        write(ctx, vec![json!({
            "sql": "INSERT INTO cell_values (id, column_id, account, conversation, value, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            "params": [format!("{column_id}|{account}|{first}"), column_id, account, first, value, now]
        })])?;
    }
    Ok(json!({ "threadId": thread_id, "columnId": column_id, "value": value }))
}

// ── the table ────────────────────────────────────────────────────────────

struct Conditions {
    sql: Vec<String>,
    args: Vec<Value>,
}

impl Conditions {
    fn add(&mut self, sql: impl Into<String>, args: Vec<Value>) {
        self.sql.push(sql.into());
        self.args.extend(args);
    }
}

fn like(value: &str) -> Value {
    let escaped = value.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_");
    json!(format!("%{escaped}%"))
}

/// Chosen values of a multi-select filter (`a|b`), lower-cased.
fn choices(value: &str) -> Vec<String> {
    value.split('|').map(|v| v.trim().to_lowercase()).filter(|v| !v.is_empty()).collect()
}

/// `yes`/`no` choices of a two-way column as a condition on `sql_yes`.
fn two_way(c: &mut Conditions, value: &str, yes: &str, no: &str, sql_yes: &str) {
    let picked = choices(value);
    let (y, n) = (picked.iter().any(|p| p == yes), picked.iter().any(|p| p == no));
    if y && !n {
        c.add(sql_yes, vec![]);
    } else if n && !y {
        c.add(format!("NOT ({sql_yes})"), vec![]);
    }
}

fn range(value: &str) -> (Option<&str>, Option<&str>) {
    let (min, max) = value.split_once('~').unwrap_or((value, value));
    (Some(min.trim()).filter(|v| !v.is_empty()), Some(max.trim()).filter(|v| !v.is_empty()))
}

/// Upper bound for a text compare: a bare day covers all of that day.
fn upper(max: &str) -> String {
    if max.len() == 10 { format!("{max}T99") } else { max.to_owned() }
}

fn comparison(value: &str) -> Option<(&str, f64)> {
    let (op, n) = value.split_once(':')?;
    let sql = match op {
        "eq" => "=",
        "neq" => "<>",
        "gt" => ">",
        "gte" => ">=",
        "lt" => "<",
        "lte" => "<=",
        _ => return None,
    };
    n.trim().parse::<f64>().ok().filter(|n| n.is_finite()).map(|n| (sql, n))
}

/// Does a stored value of a custom column pass the filter?
fn custom_passes(kind: &str, stored: &str, filter: &str) -> bool {
    match kind {
        "number" => {
            let (Some((op, want)), Ok(have)) = (comparison(filter), stored.parse::<f64>()) else { return false };
            match op {
                "=" => have == want,
                "<>" => have != want,
                ">" => have > want,
                ">=" => have >= want,
                "<" => have < want,
                _ => have <= want,
            }
        }
        "date" | "datetime" => {
            let (min, max) = range(filter);
            min.is_none_or(|m| stored >= m) && max.is_none_or(|m| stored <= upper(m).as_str())
        }
        "select" => choices(filter).iter().any(|c| *c == stored.to_lowercase()),
        _ => stored.to_lowercase().contains(&filter.to_lowercase()),
    }
}

/// `tm.thread_id [NOT] IN (<ids>)`; the ids are our own integers.
fn in_threads(ids: &[i64], negate: bool) -> String {
    if ids.is_empty() {
        return if negate { "1".into() } else { "0".into() };
    }
    let list: Vec<String> = ids.iter().map(i64::to_string).collect();
    format!("tm.thread_id {}IN ({})", if negate { "NOT " } else { "" }, list.join(","))
}

fn builtin_filter(c: &mut Conditions, account_id: i64, column: &str, value: &str) -> bool {
    match column {
        "from" => c.add("(tm.from_name LIKE ? ESCAPE '\\' OR tm.from_address LIKE ? ESCAPE '\\')", vec![like(value), like(value)]),
        "subject" => c.add("tm.subject LIKE ? ESCAPE '\\'", vec![like(value)]),
        "to" | "cc" | "bcc" => c.add(
            format!("tm.thread_id IN (SELECT m.thread_id FROM message m WHERE m.account_id = ? AND m.{column}_addresses LIKE ? ESCAPE '\\')"),
            vec![json!(account_id), like(value)],
        ),
        "date" => {
            let (min, max) = range(value);
            if let Some(min) = min {
                c.add("tm.latest_date >= ?", vec![json!(min)]);
            }
            if let Some(max) = max {
                c.add("tm.latest_date <= ?", vec![json!(upper(max))]);
            }
        }
        "messages" => {
            if let Some((op, n)) = comparison(value) {
                c.add(format!("tm.msg_count {op} ?"), vec![json!(n)]);
            }
        }
        "status" => two_way(c, value, "unread", "read", "tm.has_unread = 1"),
        "pinned" => two_way(c, value, "pinned", "not pinned", "tm.is_flagged = 1"),
        "attachments" => two_way(
            c, value, "with attachment", "no attachment",
            &format!("tm.thread_id IN (SELECT m.thread_id FROM message m WHERE m.account_id = {account_id} AND m.has_attachments = 1)"),
        ),
        "category" => {
            let picked: Vec<Value> = choices(value)
                .iter()
                .filter_map(|p| match p.as_str() {
                    "people" | "person" => Some("person"),
                    "notifications" | "notification" => Some("notification"),
                    "newsletters" | "newsletter" => Some("newsletter"),
                    _ => None,
                })
                .map(|p| json!(p))
                .collect();
            if !picked.is_empty() {
                c.add(format!("tm.thread_id IN (SELECT m.thread_id FROM message m WHERE m.category IN ({}))", marks(picked.len())), picked);
            }
        }
        "tags" => {
            let picked: Vec<Value> = choices(value).iter().map(|p| json!(p)).collect();
            if !picked.is_empty() {
                let mut args = vec![json!(account_id)];
                let sql = format!(
                    "tm.thread_id IN (SELECT m.thread_id FROM tag t JOIN message_tag mt ON mt.tag_id = t.id JOIN message m ON m.id = mt.message_id WHERE t.account_id = ? AND lower(t.name) IN ({}))",
                    marks(picked.len())
                );
                args.extend(picked);
                c.add(sql, args);
            }
        }
        _ => return false,
    }
    true
}

fn builtin_sort(column: &str) -> Option<&'static str> {
    Some(match column {
        "date" => DATE,
        "from" => "COALESCE(NULLIF(tm.from_name, ''), tm.from_address, '') COLLATE NOCASE",
        "subject" => "COALESCE(tm.subject, '') COLLATE NOCASE",
        "messages" => "tm.msg_count",
        "status" => "tm.has_unread",
        "pinned" => "tm.is_flagged",
        _ => return None,
    })
}

/// Thread ids in the order of a custom column's values.
fn custom_order(ctx: &Ctx, column: &Value, account: &str, account_id: i64, descending: bool) -> Result<Vec<i64>, MethodError> {
    let mut values = column_values(ctx, text(column, "id"), account, account_id)?;
    let numeric = text(column, "type") == "number";
    values.sort_by(|(_, a), (_, b)| {
        let by = if numeric {
            let n = |v: &str| v.parse::<f64>().unwrap_or(f64::MAX);
            n(a).total_cmp(&n(b))
        } else {
            a.to_lowercase().cmp(&b.to_lowercase())
        };
        if descending { by.reverse() } else { by }
    });
    Ok(values.into_iter().map(|(id, _)| id).collect())
}

/// Replaced by `arrived::thread_date` when the page's SQL is written.
const DATE: &str = "{date}";
const TIE: &str = "{date} DESC, tm.thread_id DESC";
/// The latest message of a thread in the mailbox; the CROSS JOIN order starts
/// from the thread's messages (see `sql.rs`).
const LATEST: &str = "FROM message m1 CROSS JOIN message_mailbox mm1 ON mm1.message_id = m1.id WHERE m1.thread_id = tm.thread_id AND mm1.mailbox_id = tm.mailbox_id ORDER BY m1.date DESC LIMIT 1";

pub fn list_table(ctx: &Ctx, params: Value) -> R {
    let mailbox_id = params["mailboxId"].as_i64().unwrap_or(0);
    let owner = db::query(
        ctx,
        "SELECT a.id, a.email FROM mailbox b JOIN account a ON a.id = b.account_id WHERE b.id = ?",
        vec![json!(mailbox_id)],
    )?;
    let Some(owner) = owner.first() else {
        return Err(MethodError::new(format!("Mailbox {mailbox_id} not found")));
    };
    let account_id = owner["id"].as_i64().unwrap_or(0);
    let account = text(owner, "email").trim().to_lowercase();
    let custom = columns(ctx)?;
    let find = |id: &str| custom.iter().find(|c| text(c, "id") == id);

    let mut c = Conditions { sql: vec!["tm.mailbox_id = ?".into()], args: vec![json!(mailbox_id)] };
    for f in params["filters"].as_array().into_iter().flatten() {
        let (column, value) = (text(f, "columnId"), text(f, "value"));
        if value.is_empty() || builtin_filter(&mut c, account_id, column, value) {
            continue;
        }
        // A saved view may still name a column that was deleted.
        let Some(col) = find(column) else { continue };
        let kind = text(col, "type");
        let values = column_values(ctx, column, &account, account_id)?;
        if kind == "boolean" {
            let picked = choices(value);
            let (yes, no) = (picked.iter().any(|p| p == "yes"), picked.iter().any(|p| p == "no"));
            if yes != no {
                let threads: Vec<i64> = values.iter().map(|(id, _)| *id).collect();
                c.add(in_threads(&threads, no), vec![]);
            }
            continue;
        }
        let threads: Vec<i64> = values.iter().filter(|(_, v)| custom_passes(kind, v, value)).map(|(id, _)| *id).collect();
        c.add(in_threads(&threads, false), vec![]);
    }
    if let Some(query) = literal_fts_query(text(&params, "search")) {
        // CROSS JOIN: start from the index's matches. With a plain JOIN SQLite
        // read every message of the account and passed Core's 5 s limit.
        c.add(
            "tm.thread_id IN (SELECT m.thread_id FROM message_fts CROSS JOIN message m ON m.id = message_fts.rowid WHERE message_fts MATCH ? AND m.account_id = ?)",
            vec![json!(query), json!(account_id)],
        );
    }
    let conditions = c.sql.join(" AND ");

    let sort_column = text(&params["sort"], "columnId");
    let descending = text(&params["sort"], "direction") != "asc";
    let direction = if descending { "DESC" } else { "ASC" };
    let (with, join, order) = if let Some(expr) = builtin_sort(sort_column) {
        (String::new(), "", format!("{expr} {direction}, {TIE}"))
    } else if let Some(col) = find(sort_column) {
        let ids = custom_order(ctx, col, &account, account_id, descending)?;
        if ids.is_empty() {
            (String::new(), "", TIE.to_owned())
        } else {
            // Rows with a value first, in its order; the rest by date.
            let ranked: Vec<String> = ids.iter().enumerate().map(|(i, id)| format!("({id},{i})")).collect();
            (
                format!("WITH ranked(tid, rk) AS (VALUES {}) ", ranked.join(",")),
                " LEFT JOIN ranked ON ranked.tid = tm.thread_id",
                format!("ranked.rk IS NULL, ranked.rk, {TIE}"),
            )
        }
    } else {
        (String::new(), "", TIE.to_owned())
    };

    let order = order.replace(DATE, &crate::arrived::thread_date());

    let limit = params["limit"].as_i64().unwrap_or(DEFAULT_LIMIT);
    let offset = params["offset"].as_i64().unwrap_or(0);
    let total = db::query(ctx, &format!("SELECT COUNT(*) AS n FROM thread_mailbox tm WHERE {conditions}"), c.args.clone())?;
    let mut args = c.args;
    args.extend([json!(limit), json!(offset)]);
    let page_sql = format!(
        "{with}SELECT tm.thread_id, tm.mailbox_id, tm.msg_count, tm.latest_date, COALESCE((SELECT m1.snippet {LATEST}), tm.snippet) AS snippet, tm.has_unread, tm.is_flagged, tm.from_name, tm.from_address, tm.subject, \
COALESCE((SELECT CASE WHEN m1.body_fetched = 0 THEN 1 ELSE 0 END {LATEST}), 1) AS snippet_stale, \
EXISTS(SELECT 1 FROM message m3 CROSS JOIN message_mailbox mm3 ON mm3.message_id = m3.id WHERE m3.thread_id = tm.thread_id AND mm3.mailbox_id = tm.mailbox_id AND m3.has_attachments = 1) AS has_attachments, \
(SELECT m1.to_addresses {LATEST}) AS to_addresses, (SELECT m1.cc_addresses {LATEST}) AS cc_addresses, (SELECT m1.bcc_addresses {LATEST}) AS bcc_addresses, (SELECT m1.category {LATEST}) AS category \
FROM thread_mailbox tm{join} WHERE {conditions} ORDER BY {order} LIMIT ? OFFSET ?"
    );
    let rows = db::query(ctx, &page_sql, args)?;
    let ids: Vec<i64> = rows.iter().filter_map(|r| r["thread_id"].as_i64()).collect();
    let mut values = if custom.is_empty() { HashMap::new() } else { values_of(ctx, &account, &ids)? };
    let mut tags = tags_of(ctx, &ids)?;
    let threads: Vec<Value> = rows
        .iter()
        .map(|r| {
            let mut thread = db::map_thread_summary(r);
            let id = r["thread_id"].as_i64().unwrap_or(0);
            if let Some(out) = thread.as_object_mut() {
                out.insert("toAddresses".into(), r["to_addresses"].clone());
                out.insert("ccAddresses".into(), r["cc_addresses"].clone());
                out.insert("bccAddresses".into(), r["bcc_addresses"].clone());
                out.insert("category".into(), r["category"].clone());
                out.insert("tags".into(), Value::Array(tags.remove(&id).unwrap_or_default()));
                out.insert("values".into(), Value::Object(values.remove(&id).unwrap_or_default()));
            }
            thread
        })
        .collect();
    Ok(json!({ "threads": threads, "total": total.first().map(|r| r["n"].clone()).unwrap_or(json!(0)) }))
}

fn tags_of(ctx: &Ctx, thread_ids: &[i64]) -> Result<HashMap<i64, Vec<Value>>, MethodError> {
    let mut out: HashMap<i64, Vec<Value>> = HashMap::new();
    for chunk in thread_ids.chunks(CHUNK) {
        let sql = format!(
            "SELECT DISTINCT m.thread_id, t.id, t.name, t.color FROM message m JOIN message_tag mt ON mt.message_id = m.id JOIN tag t ON t.id = mt.tag_id WHERE m.thread_id IN ({}) ORDER BY t.name LIMIT 1000",
            marks(chunk.len())
        );
        for row in db::query(ctx, &sql, chunk.iter().map(|id| json!(id)).collect())? {
            if let Some(id) = row["thread_id"].as_i64() {
                out.entry(id).or_default().push(json!({ "id": row["id"], "name": row["name"], "color": row["color"] }));
            }
        }
    }
    Ok(out)
}

/// What this account's mail says about one address: the names it used, how
/// much mail went each way, and its latest conversations in the mailbox.
pub fn get_sender(ctx: &Ctx, params: Value) -> R {
    let mailbox_id = params["mailboxId"].as_i64().unwrap_or(0);
    let address = text(&params, "address").trim().to_owned();
    let owner = db::query(
        ctx,
        "SELECT a.id, a.email FROM mailbox b JOIN account a ON a.id = b.account_id WHERE b.id = ?",
        vec![json!(mailbox_id)],
    )?;
    let Some(owner) = owner.first() else {
        return Err(MethodError::new(format!("Mailbox {mailbox_id} not found")));
    };
    let account_id = owner["id"].clone();
    let names = db::query(
        ctx,
        "SELECT from_name, COUNT(*) AS n, MIN(date) AS first, MAX(date) AS last FROM message WHERE account_id = ? AND from_address = ? COLLATE NOCASE GROUP BY from_name ORDER BY n DESC LIMIT 1000",
        vec![account_id.clone(), json!(address)],
    )?;
    let received: i64 = names.iter().filter_map(|r| r["n"].as_i64()).sum();
    let first = names.iter().filter_map(|r| r["first"].as_str()).min();
    let last = names.iter().filter_map(|r| r["last"].as_str()).max();
    let used: Vec<&str> = names.iter().filter_map(|r| r["from_name"].as_str()).filter(|n| !n.is_empty()).take(5).collect();
    let sent = db::query(
        ctx,
        "SELECT COUNT(*) AS n FROM message WHERE account_id = ? AND from_address = ? COLLATE NOCASE AND to_addresses LIKE ? ESCAPE '\\'",
        vec![account_id.clone(), owner["email"].clone(), like(&format!("\"{address}\""))],
    )?;
    let recent = db::query(
        ctx,
        "SELECT m.thread_id, MAX(m.date) AS date, tm.subject, tm.has_unread FROM message m JOIN thread_mailbox tm ON tm.thread_id = m.thread_id AND tm.mailbox_id = ? WHERE m.account_id = ? AND m.from_address = ? COLLATE NOCASE GROUP BY m.thread_id ORDER BY 2 DESC LIMIT 8",
        vec![json!(mailbox_id), account_id, json!(address)],
    )?;
    let recent: Vec<Value> = recent
        .iter()
        .map(|r| json!({ "threadId": r["thread_id"], "date": r["date"], "subject": r["subject"], "hasUnread": r["has_unread"].as_i64() == Some(1) }))
        .collect();
    Ok(json!({
        "address": address, "names": used, "received": received, "sent": sent.first().map(|r| r["n"].clone()).unwrap_or(json!(0)),
        "firstDate": first, "lastDate": last, "recent": recent
    }))
}
