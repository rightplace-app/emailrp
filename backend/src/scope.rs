//! One account per Email Applet (rightplace-project
//! docs/design/features/email/one-account-per-applet-design.md 3.6).
//!
//! A call made for an Email Resource works on that Resource's account only:
//! the account is the one whose address the Resource's config names
//! (`emailAddress`), every `accountId` the caller gave is replaced by it, and
//! every mailbox, message, thread, tag or draft id the call names must belong
//! to it. A call without a Resource (the Email Applet's own page through the
//! trusted host bridge) passes as given and must name its account.

use crate::db;
use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Value};

/// Verbs that never touch one account's mail.
const UNSCOPED: &[&str] = &["extractKnowledge", "health", "getResourceContext", "listViews"];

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

pub const NOT_CONNECTED: &str = "EMAIL_NOT_CONNECTED";
pub const ACCOUNT_REQUIRED: &str = "EMAIL_ACCOUNT_REQUIRED";
pub const NOT_IN_ACCOUNT: &str = "EMAIL_NOT_IN_ACCOUNT";

fn resource_bound(ctx: &Ctx) -> bool {
    ctx.resource_id.as_deref().is_some_and(|id| !id.is_empty())
}

/// The account id of the calling Resource, or `None` for a call without one.
pub fn bound_account(ctx: &Ctx) -> Result<Option<i64>, MethodError> {
    if !resource_bound(ctx) {
        return Ok(None);
    }
    let config = ctx.op("resource.getConfig", json!({}))?;
    let address = config
        .get("emailAddress")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|a| !a.is_empty())
        .ok_or_else(|| MethodError::coded(NOT_CONNECTED, "This Email Applet has no email account connected."))?;
    let rows = db::query(ctx, "SELECT id FROM account WHERE lower(email) = lower(?)", vec![json!(address)])?;
    let id = rows
        .first()
        .and_then(|r| r.get("id"))
        .and_then(Value::as_i64)
        .ok_or_else(|| {
            MethodError::coded(NOT_CONNECTED, format!("{address} is not connected on this device. Open the Email Applet to connect it."))
        })?;
    Ok(Some(id))
}

/// Apply the Resource's account to `params` of `verb` (see the module text).
pub fn scope(ctx: &Ctx, verb: &str, params: Value) -> Result<Value, MethodError> {
    if UNSCOPED.contains(&verb) {
        return Ok(params);
    }
    let Some(account) = bound_account(ctx)? else {
        return require_account(verb, params);
    };
    let mut params = params;
    set_account(verb, &mut params, account);
    check_owned(ctx, &params, account)?;
    if let Some(input) = params.get("input").cloned() {
        check_owned(ctx, &input, account)?;
    }
    Ok(params)
}

/// Does the schema of `verb` declare `accountId` at `params` or `params.input`?
fn declares_account(verb: &str) -> (bool, bool) {
    let Some(method) = crate::schema::method(verb) else { return (false, false) };
    let props = &method["paramsSchema"]["properties"];
    (props.get("accountId").is_some(), props["input"]["properties"].get("accountId").is_some())
}

fn set_account(verb: &str, params: &mut Value, account: i64) {
    let (top, input) = declares_account(verb);
    if top {
        if let Some(obj) = params.as_object_mut() {
            obj.insert("accountId".into(), json!(account));
        }
    }
    if input {
        if let Some(obj) = params.get_mut("input").and_then(Value::as_object_mut) {
            obj.insert("accountId".into(), json!(account));
        }
    }
}

/// Without a Resource the caller names the account itself, as before.
fn require_account(verb: &str, params: Value) -> Result<Value, MethodError> {
    let (top, input) = declares_account(verb);
    let given = |v: Option<&Value>| v.is_some_and(|a| !a.is_null());
    let missing = (top && !given(params.get("accountId")) && verb_requires_account(verb))
        || (input && !given(params.get("input").and_then(|i| i.get("accountId"))));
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

fn check_owned(ctx: &Ctx, params: &Value, account: i64) -> Result<(), MethodError> {
    for (key, table) in OWNED_IDS {
        let ids = ids_at(params, key);
        if ids.is_empty() {
            continue;
        }
        let marks = vec!["?"; ids.len()].join(",");
        let sql = format!("SELECT COUNT(*) AS n FROM {table} WHERE account_id = ? AND id IN ({marks})");
        let mut args = vec![json!(account)];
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
            return Err(MethodError::coded(NOT_IN_ACCOUNT, format!("{key} does not belong to this Email Applet's account.")));
        }
    }
    Ok(())
}
