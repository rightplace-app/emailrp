//! The account list of an Email Applet as it travels to the person's other
//! computers (owner, 2026-12-24).
//!
//! An Email Applet lists its accounts in its Resource config, which stays on the
//! computer. The table `accounts` of the Applet's synced database `fields`
//! carries the same list and each account's server settings, so a second
//! computer shows the accounts as "not connected on this device" with the form
//! filled in.
//!
//! **Never a secret.** Only the columns of `COLUMNS` are written: the address,
//! the display name, the provider, how it signs in, hosts, ports, security and
//! user name. No password, token, Google client id or client secret is read or
//! written here (rule 86); every computer signs in for itself.
//!
//! A row is never deleted. `listed = 0` means the account was taken out of this
//! Applet on some computer; the other computers ask before they remove theirs.

use std::collections::HashSet;

use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Value};

use crate::sql::SQL_LIST_ACCOUNTS;
use crate::{db, scope, table};

type R = Result<Value, MethodError>;

/// Migration `002` of the Applet's database `fields`.
pub const SCHEMA: &str = "CREATE TABLE accounts (\
id TEXT PRIMARY KEY, address TEXT NOT NULL DEFAULT '', display_name TEXT, \
provider TEXT NOT NULL DEFAULT '', auth_method TEXT NOT NULL DEFAULT '', \
imap_host TEXT, imap_port INTEGER, imap_security TEXT, \
smtp_host TEXT, smtp_port INTEGER, smtp_security TEXT, \
username TEXT, sort_order REAL NOT NULL DEFAULT 0, listed INTEGER NOT NULL DEFAULT 1, \
updated_at INTEGER NOT NULL DEFAULT 0);";

/// Every column of `accounts`. A writer names no other column.
pub const COLUMNS: &[&str] = &[
    "id", "address", "display_name", "provider", "auth_method", "imap_host", "imap_port", "imap_security",
    "smtp_host", "smtp_port", "smtp_security", "username", "sort_order", "listed", "updated_at",
];

/// The columns an `INSERT` of an account fills from this computer, after `id`.
const PUBLISHED: &[&str] = &[
    "address", "display_name", "provider", "auth_method", "imap_host", "imap_port", "imap_security",
    "smtp_host", "smtp_port", "smtp_security", "username", "sort_order",
];

/// The ten settings `updateSyncedAccount` may change in an existing row. Never
/// `sort_order` (each computer keeps its own order) and never `listed`.
const SETTINGS: &[&str] = &[
    "display_name", "provider", "auth_method", "imap_host", "imap_port", "imap_security",
    "smtp_host", "smtp_port", "smtp_security", "username",
];

/// Mail of an account that has not gone out, or of which that is not known.
const SQL_WAITING_TO_SEND: &str =
    "SELECT COUNT(*) AS n FROM outbox WHERE account_id = ? AND state IN ('queued','sending','delivery_uncertain','failed')";

/// The keys read from one `mail.connProfiles` entry. Every other key of the
/// reply is ignored.
const PROFILE_KEYS: [&str; 5] = ["protocol", "host", "port", "security", "username"];

fn require_bound(ctx: &Ctx) -> Result<(), MethodError> {
    if table::bound(ctx) {
        return Ok(());
    }
    Err(MethodError::coded(table::NEEDS_APPLET, "Call this method for an Email Applet: its account list belongs to it."))
}

/// The id of an account's row: its address, trimmed and lower-cased.
fn key(address: &str) -> String {
    address.trim().to_lowercase()
}

fn select(tail: &str) -> String {
    format!("SELECT {} FROM accounts {tail}", COLUMNS.join(", "))
}

fn col<'a>(row: &'a Value, name: &str) -> &'a Value {
    row.get(name).unwrap_or(&Value::Null)
}

fn listed(row: &Value) -> bool {
    col(row, "listed").as_f64() != Some(0.0)
}

/// Equal as SQLite stores them: `0` and `0.0` are one number.
fn same(a: &Value, b: &Value) -> bool {
    match (a.as_f64(), b.as_f64()) {
        (Some(x), Some(y)) => x == y,
        _ => a == b,
    }
}

/// What the page does with a synced row on this computer.
///
/// `in_config`: this Applet's config lists the address. `on_device`: the account
/// is connected on this computer. `elsewhere`: another Email Applet on this
/// computer lists the address.
pub fn state_of(listed: bool, in_config: bool, on_device: bool, elsewhere: bool) -> &'static str {
    match (listed, in_config, on_device) {
        (true, false, _) if elsewhere => "elsewhere",
        (true, false, _) => "adopt",
        (true, true, true) => "connected",
        (true, true, false) => "not_connected",
        (false, false, _) => "gone",
        (false, true, false) => "drop",
        (false, true, true) => "removed_elsewhere",
    }
}

/// The addresses the other Email Applets on this computer list.
fn listed_by_other_applets(ctx: &Ctx) -> Result<HashSet<String>, MethodError> {
    let mut out = HashSet::new();
    let own = ctx.resource_id.as_deref().unwrap_or("");
    let list = ctx.op("resources.listByType", json!({ "resourceType": "email" }))?;
    for item in list.as_array().cloned().unwrap_or_default() {
        let id = item.get("id").cloned().unwrap_or(Value::Null);
        if id.as_str() == Some(own) {
            continue;
        }
        let row = ctx.op("resources.get", json!({ "id": id }))?;
        let config: Value =
            row.get("configJson").and_then(Value::as_str).and_then(|c| serde_json::from_str(c).ok()).unwrap_or(Value::Null);
        out.extend(scope::config_addresses(&config));
    }
    Ok(out)
}

/// The synced account list with, for each account, what this computer has to do
/// about it. Used by the Email Applet's own page.
pub fn list_synced(ctx: &Ctx, _: Value) -> R {
    require_bound(ctx)?;
    table::migrate(ctx)?;
    let rows = table::fields(ctx, &select("ORDER BY sort_order, id"), json!([]))?;
    let config = scope::config_addresses(&ctx.op("resource.getConfig", json!({}))?);
    let device: HashSet<String> = db::query(ctx, SQL_LIST_ACCOUNTS, vec![])?
        .iter()
        .filter_map(|r| r.get("email").and_then(Value::as_str))
        .map(key)
        .collect();
    let id_of = |row: &Value| col(row, "id").as_str().unwrap_or("").to_owned();
    // Read only when it decides something: a listed row this Applet does not list.
    let elsewhere = if rows.iter().any(|r| listed(r) && !config.contains(&id_of(r))) {
        listed_by_other_applets(ctx)?
    } else {
        HashSet::new()
    };
    // Whether the Applet's sync is on. An app that does not let a method ask (1.0.0-rc.21 admits
    // `resourceSync.status` from the page only) gives null, "unknown": the page then asks the app itself.
    let status: Result<Value, MethodError> = ctx.op("resourceSync.status", json!({})).map_err(Into::into);
    let sync_on = match status {
        Ok(status) => json!(status.get("enabled").and_then(Value::as_bool).unwrap_or(false)),
        Err(err) if err.message.contains("not admitted") => Value::Null,
        Err(err) => return Err(err),
    };
    let accounts: Vec<Value> = rows
        .iter()
        .map(|r| {
            let id = id_of(r);
            let address = col(r, "address").as_str().filter(|a| !a.trim().is_empty()).unwrap_or(&id).to_owned();
            let is_listed = listed(r);
            json!({
                "address": address,
                "displayName": col(r, "display_name"),
                "provider": col(r, "provider"),
                "authMethod": col(r, "auth_method"),
                "imapHost": col(r, "imap_host"),
                "imapPort": col(r, "imap_port"),
                "imapSecurity": col(r, "imap_security"),
                "smtpHost": col(r, "smtp_host"),
                "smtpPort": col(r, "smtp_port"),
                "smtpSecurity": col(r, "smtp_security"),
                "username": col(r, "username"),
                "listed": is_listed,
                "state": state_of(is_listed, config.contains(&id), device.contains(&id), elsewhere.contains(&id)),
            })
        })
        .collect();
    Ok(json!({ "syncOn": sync_on, "accounts": accounts }))
}

/// One profile entry of `protocol`, as `(host, port, security, username)`.
fn profile(profiles: &Value, protocol: &str) -> Option<[Value; 4]> {
    let entry = profiles.as_array()?.iter().find(|p| p.get(PROFILE_KEYS[0]).and_then(Value::as_str) == Some(protocol))?;
    let pick = |key: &str| entry.get(key).cloned().unwrap_or(Value::Null);
    Some([pick(PROFILE_KEYS[1]), pick(PROFILE_KEYS[2]), pick(PROFILE_KEYS[3]), pick(PROFILE_KEYS[4])])
}

/// The value of each `PUBLISHED` column for an account of this computer.
fn published(account: &Value, profiles: &Value, sort_order: usize) -> Vec<Value> {
    let [imap_host, imap_port, imap_security, imap_user] = profile(profiles, "imap").unwrap_or_default();
    let [smtp_host, smtp_port, smtp_security, smtp_user] = profile(profiles, "smtp").unwrap_or_default();
    let username = if imap_user.is_null() { smtp_user } else { imap_user };
    let text = |name: &str| json!(col(account, name).as_str().unwrap_or(""));
    vec![
        json!(col(account, "email").as_str().unwrap_or("").trim()),
        col(account, "display_name").clone(),
        text("provider"),
        text("auth_method"),
        imap_host,
        imap_port,
        imap_security,
        smtp_host,
        smtp_port,
        smtp_security,
        username,
        json!(sort_order),
    ]
}

/// The `INSERT` of an account's row: `id`, the `PUBLISHED` values, `listed = 1`.
fn insert(id: &str, values: &[Value], now: i64) -> Value {
    let mut params = vec![json!(id)];
    params.extend(values.iter().cloned());
    params.extend([json!(1), json!(now)]);
    let sql = format!(
        "INSERT INTO accounts (id, {}, listed, updated_at) VALUES ({})",
        PUBLISHED.join(", "),
        vec!["?"; params.len()].join(", ")
    );
    json!({ "sql": sql, "params": params })
}

fn rows_of(ctx: &Ctx, ids: &[&str]) -> Result<Vec<Value>, MethodError> {
    table::fields(ctx, &select("WHERE id IN (SELECT value FROM json_each(?))"), json!([json!(ids).to_string()]))
}

/// Put the accounts this computer has connected for this Applet into the synced
/// list, each with its server settings. Only an account that has **no row yet**
/// is written: an existing row is never changed here, so two computers that both
/// have an account never write over each other by comparing (a row changes only
/// by an act of the person: `updateSyncedAccount`, `setAccountListed`).
pub fn publish(ctx: &Ctx, _: Value) -> R {
    require_bound(ctx)?;
    table::migrate(ctx)?;
    let order = scope::config_addresses_in_order(&ctx.op("resource.getConfig", json!({}))?);
    let mine = scope::bound_accounts(ctx)?.unwrap_or_default();
    // (row id, account id, account row, place in the config)
    let mut accounts: Vec<(String, i64, Value, usize)> = Vec::new();
    if !mine.is_empty() {
        for account in db::query(ctx, SQL_LIST_ACCOUNTS, vec![])? {
            let Some(account_id) = account.get("id").and_then(Value::as_i64).filter(|id| mine.contains(id)) else { continue };
            let id = key(col(&account, "email").as_str().unwrap_or(""));
            let Some(index) = order.iter().position(|a| *a == id) else { continue };
            if !accounts.iter().any(|(seen, ..)| *seen == id) {
                accounts.push((id, account_id, account, index));
            }
        }
    }
    if accounts.is_empty() {
        return Ok(json!({ "written": 0 }));
    }
    let ids: Vec<&str> = accounts.iter().map(|(id, ..)| id.as_str()).collect();
    let existing = rows_of(ctx, &ids)?;
    let now = rp_applet_guest::now_ms() as i64;
    let mut statements: Vec<Value> = Vec::new();
    for (id, account_id, account, index) in &accounts {
        if existing.iter().any(|r| col(r, "id").as_str() == Some(id.as_str())) {
            continue;
        }
        let profiles = ctx.op("mail.connProfiles", json!({ "accountId": account_id }))?;
        statements.push(insert(id, &published(account, &profiles, *index), now));
    }
    let written = statements.len();
    if written > 0 {
        table::write(ctx, statements)?;
    }
    Ok(json!({ "written": written }))
}

/// Write one account's settings into its row, after the person connected it or
/// saved an edit of it on this computer. Changes only the settings that differ;
/// never the order and never `listed`.
///
/// `fields: "connection"` (after a connect) leaves the display name of an
/// existing row alone: a connect proves the servers, ports, security and user
/// name, not the name, and a connect form that was opened earlier would put an
/// older name back. `"all"`, the default, is for a saved edit. A missing row is
/// written whole either way.
pub fn update_synced(ctx: &Ctx, params: Value) -> R {
    require_bound(ctx)?;
    table::migrate(ctx)?;
    let connection_only = match params.get("fields").and_then(Value::as_str) {
        None | Some("all") => false,
        Some("connection") => true,
        Some(other) => {
            return Err(MethodError::coded(table::INVALID_VALUE, format!("fields is \"connection\" or \"all\", not \"{other}\".")));
        }
    };
    let account_id = params.get("accountId").and_then(Value::as_i64).unwrap_or(0);
    let Some(account) = db::query(ctx, SQL_LIST_ACCOUNTS, vec![])?.into_iter().find(|a| a.get("id").and_then(Value::as_i64) == Some(account_id)) else {
        return Err(MethodError::coded(scope::NOT_IN_ACCOUNT, format!("Account {account_id} is not on this device.")));
    };
    let id = key(col(&account, "email").as_str().unwrap_or(""));
    let profiles = ctx.op("mail.connProfiles", json!({ "accountId": account_id }))?;
    let existing = rows_of(ctx, &[id.as_str()])?;
    let now = rp_applet_guest::now_ms() as i64;
    let statement = match existing.first() {
        None => {
            let order = scope::config_addresses_in_order(&ctx.op("resource.getConfig", json!({}))?);
            let index = order.iter().position(|a| *a == id).unwrap_or(order.len());
            insert(&id, &published(&account, &profiles, index), now)
        }
        Some(row) => {
            let values = published(&account, &profiles, 0);
            let changed: Vec<(&str, &Value)> = PUBLISHED
                .iter()
                .copied()
                .zip(&values)
                .filter(|(name, _)| !(connection_only && *name == "display_name"))
                .filter(|(name, value)| SETTINGS.contains(name) && !same(col(row, name), value))
                .collect();
            if changed.is_empty() {
                return Ok(json!({ "written": 0 }));
            }
            let sets: Vec<String> = changed.iter().map(|(name, _)| format!("{name} = ?")).collect();
            let mut args: Vec<Value> = changed.iter().map(|(_, value)| (*value).clone()).collect();
            args.extend([json!(now), json!(id)]);
            json!({ "sql": format!("UPDATE accounts SET {}, updated_at = ? WHERE id = ?", sets.join(", ")), "params": args })
        }
    };
    table::write(ctx, vec![statement])?;
    Ok(json!({ "written": 1 }))
}

/// The mail store's guard refused the read (SQLite's words for it, as Core
/// passes them on): an app that does not let Applets count the outbox yet.
fn read_refused(err: &MethodError) -> bool {
    let message = err.message.to_lowercase();
    message.contains("prohibited") || message.contains("not authorized")
}

/// What a removal of an account from this computer would lose for good: the
/// drafts whose last changes are not saved at the mail provider, and the mail
/// that has not gone out, or of which that is not known.
///
/// Of the outbox an Applet may read only `account_id` and `state`, to count.
/// Mail that was sent and only waits to be filed in the Sent folder
/// (`sent_archive_pending`) is not counted. An app that refuses the outbox read
/// altogether gives `waitingToSend: null`, "unknown": the page then says so
/// without a number. Any other failure fails the method.
pub fn removal_facts(ctx: &Ctx, params: Value) -> R {
    require_bound(ctx)?;
    let account_id = params.get("accountId").cloned().unwrap_or(Value::Null);
    let count = |rows: Vec<Value>| rows.first().and_then(|r| r.get("n")).and_then(Value::as_i64).unwrap_or(0);
    let drafts = count(db::query(ctx, "SELECT COUNT(*) AS n FROM draft WHERE account_id = ? AND remote_sync_state <> 'synced'", vec![account_id.clone()])?);
    let waiting = match db::query(ctx, SQL_WAITING_TO_SEND, vec![account_id]) {
        Ok(rows) => json!(count(rows)),
        Err(err) if read_refused(&err) => Value::Null,
        Err(err) => return Err(err),
    };
    Ok(json!({ "unsavedDrafts": drafts, "waitingToSend": waiting }))
}

/// Take an account out of this Applet on all the person's computers
/// (`listed: false`), or put it back (`listed: true`).
pub fn set_listed(ctx: &Ctx, params: Value) -> R {
    require_bound(ctx)?;
    table::migrate(ctx)?;
    let address = params.get("address").and_then(Value::as_str).unwrap_or("").trim().to_owned();
    let id = key(&address);
    if id.is_empty() {
        return Err(MethodError::coded(table::INVALID_VALUE, "Name the account's address."));
    }
    let listed = params.get("listed").and_then(Value::as_bool).unwrap_or(false);
    let flag = i64::from(listed);
    let now = rp_applet_guest::now_ms() as i64;
    let exists = !table::fields(ctx, "SELECT id FROM accounts WHERE id = ?", json!([id]))?.is_empty();
    if exists {
        // Also when the value is already that: the newer `updated_at` is what
        // makes this choice win a merge with another computer's.
        table::write(ctx, vec![json!({ "sql": "UPDATE accounts SET listed = ?, updated_at = ? WHERE id = ?", "params": [flag, now, id] })])?;
    } else if !listed {
        // The removal travels even if the account was never published.
        table::write(ctx, vec![json!({
            "sql": "INSERT INTO accounts (id, address, listed, updated_at) VALUES (?, ?, ?, ?)",
            "params": [id, address, flag, now]
        })])?;
    }
    Ok(json!({ "ok": true }))
}
