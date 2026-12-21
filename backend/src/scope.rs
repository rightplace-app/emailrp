//! Accounts of an Email Applet (owner, 2026-12-16: one Email Applet holds
//! several email accounts).
//!
//! A call made for an Email Resource works on that Resource's accounts only:
//! the accounts whose addresses the Resource's config lists
//! (`emailAddresses`). An `accountId` the caller gives must be one of them;
//! when the caller gives none and the Applet has exactly one account, that one
//! is filled in. Every mailbox, message, thread, tag or draft id the call names
//! must belong to the chosen account (or, with none chosen, to one of the
//! Applet's accounts). A call without a Resource passes as given and must name
//! its account.

use crate::db;
use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Value};

/// Verbs that never touch one account's mail.
const UNSCOPED: &[&str] = &["extractKnowledge", "health", "getResourceContext", "listViews", "listTableColumns", "saveTableColumn", "deleteTableColumn"];

/// Verbs that connect a new account. They run before the account is listed in
/// the Resource's config, so they pass with no account check.
const SETUP: &[&str] = &["addAccount", "connectGoogle", "testConnection", "testConnectionRaw", "connProfiles", "startServices"];

/// `(params key, table)` of ids that must belong to the account, looked up in
/// `params` and in `params.input`.
const OWNED_IDS: &[(&str, &str)] = &[
    ("mailboxId", "mailbox"),
    ("fromMailboxId", "mailbox"),
    ("toMailboxId", "mailbox"),
    ("messageId", "message"),
    ("messageIds", "message"),
    ("threadId", "thread"),
    ("tagId", "tag"),
    ("draftId", "draft"),
];

/// Nested param objects that carry their own `accountId` and owned ids:
/// `input` (writes) and `filter` (`searchAdvanced`).
const NESTED: &[&str] = &["input", "filter"];

pub const NOT_CONNECTED: &str = "EMAIL_NOT_CONNECTED";
pub const ACCOUNT_REQUIRED: &str = "EMAIL_ACCOUNT_REQUIRED";
pub const NOT_IN_ACCOUNT: &str = "EMAIL_NOT_IN_ACCOUNT";

fn resource_bound(ctx: &Ctx) -> bool {
    ctx.resource_id.as_deref().is_some_and(|id| !id.is_empty())
}

/// The addresses a Resource config lists, trimmed and lower-cased.
pub fn config_addresses(config: &Value) -> Vec<String> {
    let mut out: Vec<String> = config
        .get("emailAddresses")
        .and_then(Value::as_array)
        .map(|list| {
            list.iter()
                .filter_map(Value::as_str)
                .map(|a| a.trim().to_lowercase())
                .filter(|a| !a.is_empty())
                .collect()
        })
        .unwrap_or_default();
    out.sort();
    out.dedup();
    out
}

/// The local account ids of the calling Resource (possibly empty), or `None`
/// for a call without one.
pub fn bound_accounts(ctx: &Ctx) -> Result<Option<Vec<i64>>, MethodError> {
    if !resource_bound(ctx) {
        return Ok(None);
    }
    let config = ctx.op("resource.getConfig", json!({}))?;
    let addresses = config_addresses(&config);
    if addresses.is_empty() {
        return Ok(Some(Vec::new()));
    }
    let marks = vec!["?"; addresses.len()].join(",");
    let sql = format!("SELECT id FROM account WHERE lower(email) IN ({marks}) ORDER BY id");
    let rows = db::query(ctx, &sql, addresses.iter().map(|a| json!(a)).collect())?;
    Ok(Some(rows.iter().filter_map(|r| r.get("id").and_then(Value::as_i64)).collect()))
}

/// Apply the Resource's accounts to `params` of `verb` (see the module text).
pub fn scope(ctx: &Ctx, verb: &str, params: Value) -> Result<Value, MethodError> {
    if UNSCOPED.contains(&verb) {
        return Ok(params);
    }
    let Some(accounts) = bound_accounts(ctx)? else {
        return require_account(verb, params);
    };
    if SETUP.contains(&verb) {
        return Ok(params);
    }
    let given = given_account(&params);
    if verb == "removeAccount" {
        // The page removes one of its own accounts, or an account no Email
        // Applet lists (a failed connect, or the reconcile).
        if let Some(id) = given {
            if accounts.contains(&id) || !listed_anywhere(ctx, id)? {
                return Ok(params);
            }
        }
        return Err(MethodError::coded(NOT_IN_ACCOUNT, "This account does not belong to this Email Applet."));
    }
    if accounts.is_empty() {
        return Err(MethodError::coded(NOT_CONNECTED, "This Email Applet has no email account connected on this device."));
    }
    let chosen = match given {
        Some(id) if accounts.contains(&id) => Some(id),
        Some(_) => return Err(MethodError::coded(NOT_IN_ACCOUNT, "accountId does not belong to this Email Applet.")),
        None if accounts.len() == 1 => Some(accounts[0]),
        None => None,
    };
    let mut params = params;
    let (top, input) = declares_account(verb);
    match chosen {
        Some(account) => set_account(&mut params, top, input, account),
        None if top || input => {
            return Err(MethodError::coded(ACCOUNT_REQUIRED, "This Email Applet has several accounts; name the accountId."));
        }
        None => {}
    }
    let owners: Vec<i64> = chosen.map(|a| vec![a]).unwrap_or(accounts);
    check_owned(ctx, &params, &owners)?;
    for key in NESTED {
        if let Some(nested) = params.get(*key).cloned() {
            check_owned(ctx, &nested, &owners)?;
        }
    }
    Ok(params)
}

/// The `accountId` the caller gave, at `params` or in a nested object.
fn given_account(params: &Value) -> Option<i64> {
    params.get("accountId").and_then(Value::as_i64).or_else(|| {
        NESTED.iter().find_map(|key| params.get(*key).and_then(|i| i.get("accountId")).and_then(Value::as_i64))
    })
}

/// Does any Email Resource list the address of account `id`?
fn listed_anywhere(ctx: &Ctx, id: i64) -> Result<bool, MethodError> {
    let rows = db::query(ctx, "SELECT email FROM account WHERE id = ?", vec![json!(id)])?;
    let Some(address) = rows.first().and_then(|r| r.get("email")).and_then(Value::as_str).map(|a| a.trim().to_lowercase()) else {
        return Ok(false);
    };
    let list = ctx.op("resources.listByType", json!({ "resourceType": "email" }))?;
    for item in list.as_array().cloned().unwrap_or_default() {
        let row = ctx.op("resources.get", json!({ "id": item.get("id").cloned().unwrap_or(Value::Null) }))?;
        let config: Value = row
            .get("configJson")
            .and_then(Value::as_str)
            .and_then(|c| serde_json::from_str(c).ok())
            .unwrap_or(Value::Null);
        if config_addresses(&config).contains(&address) {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Does the schema of `verb` declare `accountId` at `params` (first) or in
/// one of its nested objects (second)?
fn declares_account(verb: &str) -> (bool, bool) {
    let Some(method) = crate::schema::method(verb) else { return (false, false) };
    let props = &method["paramsSchema"]["properties"];
    (props.get("accountId").is_some(), NESTED.iter().any(|key| props[*key]["properties"].get("accountId").is_some()))
}

fn set_account(params: &mut Value, top: bool, nested: bool, account: i64) {
    if top {
        if let Some(obj) = params.as_object_mut() {
            obj.insert("accountId".into(), json!(account));
        }
    }
    if nested {
        for key in NESTED {
            if let Some(obj) = params.get_mut(*key).and_then(Value::as_object_mut) {
                obj.insert("accountId".into(), json!(account));
            }
        }
    }
}

/// Without a Resource the caller names the account itself, as before.
fn require_account(verb: &str, params: Value) -> Result<Value, MethodError> {
    let (top, input) = declares_account(verb);
    let given = |v: Option<&Value>| v.is_some_and(|a| !a.is_null());
    let missing = (top && !given(params.get("accountId")) && verb_requires_account(verb))
        || (input && !NESTED.iter().any(|key| given(params.get(*key).and_then(|i| i.get("accountId")))));
    if missing {
        return Err(MethodError::coded(ACCOUNT_REQUIRED, "Call this method for an Email Applet, or name its accountId."));
    }
    Ok(params)
}

/// `getOverview` and `getTimeseries` accept no account (every account) when
/// called without a Resource, as before.
fn verb_requires_account(verb: &str) -> bool {
    !matches!(verb, "getOverview" | "getTimeseries")
}

fn ids_at(params: &Value, key: &str) -> Vec<Value> {
    match params.get(key) {
        Some(Value::Array(items)) => items.iter().filter(|v| !v.is_null()).cloned().collect(),
        Some(Value::Null) | None => Vec::new(),
        Some(other) => vec![other.clone()],
    }
}

fn check_owned(ctx: &Ctx, params: &Value, accounts: &[i64]) -> Result<(), MethodError> {
    for (key, table) in OWNED_IDS {
        let ids = ids_at(params, key);
        if ids.is_empty() {
            continue;
        }
        let account_marks = vec!["?"; accounts.len()].join(",");
        let marks = vec!["?"; ids.len()].join(",");
        let sql = format!("SELECT COUNT(*) AS n FROM {table} WHERE account_id IN ({account_marks}) AND id IN ({marks})");
        let mut args: Vec<Value> = accounts.iter().map(|a| json!(a)).collect();
        args.extend(ids.iter().cloned());
        let rows = db::query(ctx, &sql, args)?;
        let found = rows.first().and_then(|r| r.get("n")).and_then(Value::as_u64).unwrap_or(0);
        let distinct = {
            let mut seen: Vec<String> = ids.iter().map(|v| v.to_string()).collect();
            seen.sort();
            seen.dedup();
            seen.len() as u64
        };
        if found != distinct {
            return Err(MethodError::coded(NOT_IN_ACCOUNT, format!("{key} does not belong to this Email Applet's accounts.")));
        }
    }
    Ok(())
}
