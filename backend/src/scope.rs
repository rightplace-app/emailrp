//! Accounts of an Email Applet (owner, 2026-12-16: one Email Applet holds
//! several email accounts).
//!
//! A call made for an Email Resource works on that Resource's accounts only:
//! the accounts whose addresses the Resource's config lists
//! (`emailAddresses`). An `accountId` the caller gives must be one of them;
//! when the caller gives none and the Applet has exactly one account, that one
//! is filled in. Every mailbox, message, thread, tag or draft id the call names
//! must belong to the chosen account (or, with none chosen, to one of the
//! Applet's accounts); with several accounts and none given, those ids choose
//! the account. The methods that touch mail are declared `scope: "resource"`, so
//! Core refuses a call that names no Email Applet (2026-12-21; until then they
//! were `global`, Core passed no Resource, and none of this ran).

use crate::db;
use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Value};

/// Verbs that never touch one account's mail, or filter by account themselves
/// (`listAccounts`). An Applet with no account yet may call them.
const UNSCOPED: &[&str] = &[
    "extractKnowledge", "health", "getResourceContext", "listViews", "saveView", "deleteView",
    "listTableColumns", "saveTableColumn", "deleteTableColumn", "listAccounts", "listDeviceAccounts",
    "listSyncedAccounts", "publishAccounts", "setAccountListed",
    "openCompose", "startServices", "setViewActive", "setSyncPaused", "testConnectionRaw",
    "listSignatures", "accountSignatures", "createSignature", "updateSignature", "deleteSignature", "assignSignature",
    // RightPlace's search: it names no account and reads the calling Applet's own (`answer.rs`).
    "answerSearch",
    // It applies this scope to the call it is asked about (`approval.rs`).
    "checkApproval",
];

/// Verbs that connect a new account. They run before the account is listed in
/// the Resource's config; an account they do name (a reconnect) must be listed.
const SETUP: &[&str] = &["addAccount", "connectGoogle"];

/// Verbs that also take an account no Email Applet lists (a failed connect, or
/// the page's cleanup of such accounts).
const CLEANUP: &[&str] = &["removeAccount", "stopSync"];

/// Verbs that work on every account of the Applet when none is named.
const EVERY_ACCOUNT: &[&str] = &["findNewMail", "search", "searchAdvanced", "searchServer", "listWaiting", "listSenders", "findMail"];

/// Verbs that may name messages of several of the Applet's accounts at once.
const MIXED: &[&str] = &["readMessages"];

/// Verbs that work on one mailbox: `mailboxId`, or `mailbox` (a role or a
/// name), or the inbox when neither is given.
const ONE_MAILBOX: &[&str] = &["list", "listMessages", "listTable", "searchServer", "syncMailbox", "tidyMail"];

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
    ("identityId", "identity"),
    ("inReplyTo", "message"),
    ("inReplyToMessageId", "message"),
];

/// Nested param objects that carry their own `accountId` and owned ids:
/// `input` (writes) and `filter` (`searchAdvanced`).
const NESTED: &[&str] = &["input", "filter"];

pub const NOT_CONNECTED: &str = "EMAIL_NOT_CONNECTED";
pub const ACCOUNT_REQUIRED: &str = "EMAIL_ACCOUNT_REQUIRED";
pub const NOT_IN_ACCOUNT: &str = "EMAIL_NOT_IN_ACCOUNT";
pub const MAILBOX_NOT_FOUND: &str = "EMAIL_MAILBOX_NOT_FOUND";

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

/// The addresses a Resource config lists, in the order it lists them: trimmed,
/// lower-cased, the first occurrence of each.
pub fn config_addresses_in_order(config: &Value) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for address in config.get("emailAddresses").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str) {
        let address = address.trim().to_lowercase();
        if !address.is_empty() && !out.contains(&address) {
            out.push(address);
        }
    }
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
    let given = given_account(&params);
    if let Some(id) = given {
        let cleanup = CLEANUP.contains(&verb) && !listed_anywhere(ctx, id)?;
        if !accounts.contains(&id) && !cleanup {
            return Err(MethodError::coded(NOT_IN_ACCOUNT, format!("Account {id} does not belong to this Email Applet.")));
        }
        if cleanup {
            return Ok(params);
        }
    }
    if SETUP.contains(&verb) {
        return Ok(params);
    }
    if accounts.is_empty() {
        return Err(MethodError::coded(NOT_CONNECTED, "This Email Applet has no email account connected on this device."));
    }
    let chosen = match given {
        Some(id) => Some(id),
        None if accounts.len() == 1 => Some(accounts[0]),
        None => account_of_ids(ctx, &params)?,
    };
    let mut params = params;
    let (top, input) = declares_account(verb);
    let names_mailbox = names_mailbox(&params);
    match chosen {
        Some(account) => set_account(&mut params, top, input, account),
        None if EVERY_ACCOUNT.contains(&verb) || (ONE_MAILBOX.contains(&verb) && names_mailbox) => {}
        None if top || input => return Err(account_required(ctx, &accounts)?),
        None => {}
    }
    if ONE_MAILBOX.contains(&verb) {
        if let (Some(account), false) = (chosen, names_mailbox) {
            params["mailboxId"] = mailbox_of(ctx, account, params["mailbox"].as_str().unwrap_or("inbox"))?;
        }
        // With no account chosen yet the name stays, for the call per account.
        if chosen.is_some() || names_mailbox {
            if let Some(object) = params.as_object_mut() {
                object.remove("mailbox");
            }
        }
    }
    let owners: Vec<i64> = match chosen {
        Some(id) if accounts.contains(&id) && !MIXED.contains(&verb) => vec![id],
        _ => accounts,
    };
    check_attachments(ctx, verb, &params, &owners)?;
    check_owned(ctx, &params, &owners)?;
    for key in NESTED {
        if let Some(nested) = params.get(*key).cloned() {
            check_owned(ctx, &nested, &owners)?;
        }
    }
    Ok(params)
}

/// Does the call name its mailbox by id, or a thread in place of one?
fn names_mailbox(params: &Value) -> bool {
    ["mailboxId", "threadId"].iter().any(|key| !ids_at(params, key).is_empty())
}

/// The refusal that says which accounts there are, so the next call can name one.
fn account_required(ctx: &Ctx, accounts: &[i64]) -> Result<MethodError, MethodError> {
    let marks = vec!["?"; accounts.len()].join(",");
    let rows = db::query(ctx, &format!("SELECT id, email FROM account WHERE id IN ({marks}) ORDER BY id"), accounts.iter().map(|a| json!(a)).collect())?;
    let list: Vec<String> = rows.iter().filter_map(|r| Some(format!("{} ({})", r["id"].as_i64()?, r["email"].as_str()?))).collect();
    Ok(MethodError::coded(ACCOUNT_REQUIRED, format!("This Email Applet has several accounts; name the accountId: {}.", list.join(", "))))
}

/// The id of the mailbox an account calls `wanted`: a role first, then a name.
/// Of two mailboxes with one role, the one that holds more mail.
pub fn mailbox_of(ctx: &Ctx, account: i64, wanted: &str) -> Result<Value, MethodError> {
    let wanted = wanted.trim().to_lowercase();
    let role = if wanted == "junk" { "spam" } else { wanted.as_str() };
    let rows = db::query(ctx, "SELECT id, name, role FROM mailbox WHERE account_id = ? ORDER BY total_messages DESC, id", vec![json!(account)])?;
    let is = |key: &str, value: &str| rows.iter().find(|r| r[key].as_str().is_some_and(|v| v.to_lowercase() == value));
    if let Some(found) = is("role", role).or_else(|| is("name", &wanted)) {
        return Ok(found["id"].clone());
    }
    // Gmail has no Archive: archived mail is in All Mail.
    if let Some(all) = is("role", "all").filter(|_| role == "archive") {
        return Ok(all["id"].clone());
    }
    let names: Vec<&str> = rows.iter().filter_map(|r| r["role"].as_str().or(r["name"].as_str())).take(30).collect();
    Err(MethodError::coded(MAILBOX_NOT_FOUND, format!("Account {account} has no mailbox \"{wanted}\"; it has: {}.", names.join(", "))))
}

/// The `accountId` the caller gave, at `params` or in a nested object.
fn given_account(params: &Value) -> Option<i64> {
    params.get("accountId").and_then(Value::as_i64).or_else(|| {
        NESTED.iter().find_map(|key| params.get(*key).and_then(|i| i.get("accountId")).and_then(Value::as_i64))
    })
}

/// The account of the first mailbox, message, thread, tag or draft the call names.
/// Whether it is one of the Applet's is `check_owned`'s decision.
fn account_of_ids(ctx: &Ctx, params: &Value) -> Result<Option<i64>, MethodError> {
    let nested = NESTED.iter().filter_map(|key| params.get(*key));
    for place in std::iter::once(params).chain(nested) {
        for (key, table) in OWNED_IDS {
            if let Some(id) = ids_at(place, key).into_iter().next() {
                let rows = db::query(ctx, &format!("SELECT account_id FROM {table} WHERE id = ?"), vec![id])?;
                return Ok(rows.first().and_then(|r| r["account_id"].as_i64()));
            }
        }
    }
    Ok(None)
}

/// Attachment ids have no account of their own: a received one belongs to its
/// message's account, an uploaded one to its draft's (none before it is saved).
fn check_attachments(ctx: &Ctx, verb: &str, params: &Value, accounts: &[i64]) -> Result<(), MethodError> {
    let input = params.get("input").unwrap_or(params);
    let mut ids = ids_at(input, "attachmentIds");
    ids.extend(ids_at(input, "attachmentId"));
    if ids.is_empty() {
        return Ok(());
    }
    let marks = |n: usize| vec!["?"; n].join(",");
    let (sql, foreign) = match verb {
        "saveAttachment" | "stageAttachmentsForDrag" => ("SELECT COUNT(DISTINCT t.id) AS n FROM attachment t JOIN message o ON o.id = t.message_id WHERE o.account_id IN", false),
        _ => ("SELECT COUNT(DISTINCT t.id) AS n FROM draft_attachment t JOIN draft o ON o.id = t.draft_id WHERE o.account_id NOT IN", true),
    };
    let mut args: Vec<Value> = accounts.iter().map(|a| json!(a)).collect();
    args.extend(ids.iter().cloned());
    let rows = db::query(ctx, &format!("{sql} ({}) AND t.id IN ({})", marks(accounts.len()), marks(ids.len())), args)?;
    let found = rows.first().and_then(|r| r["n"].as_u64()).unwrap_or(0);
    if (foreign && found > 0) || (!foreign && found != distinct(&ids)) {
        return Err(MethodError::coded(NOT_IN_ACCOUNT, "The attachment does not belong to this Email Applet's accounts."));
    }
    Ok(())
}

fn distinct(ids: &[Value]) -> u64 {
    let mut seen: Vec<String> = ids.iter().map(Value::to_string).collect();
    seen.sort();
    seen.dedup();
    seen.len() as u64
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
    if matches!(verb, "list" | "listMessages" | "listTable") && names_mailbox(&params) {
        return Ok(params);
    }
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

/// The ids at `key`. 0 is the page's and other Applets' "not known", not an id.
fn ids_at(params: &Value, key: &str) -> Vec<Value> {
    let items = match params.get(key) {
        Some(Value::Array(items)) => items.clone(),
        Some(other) => vec![other.clone()],
        None => Vec::new(),
    };
    items.into_iter().filter(|v| !v.is_null() && v.as_i64() != Some(0)).collect()
}

/// Do all of `messages` belong to the Applet's accounts?
pub fn check_messages(ctx: &Ctx, messages: &[Value]) -> Result<(), MethodError> {
    match bound_accounts(ctx)? {
        Some(accounts) => check_owned(ctx, &json!({ "messageIds": messages }), &accounts),
        None => Ok(()),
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
        if found != distinct(&ids) {
            return Err(MethodError::coded(NOT_IN_ACCOUNT, format!("{key} does not belong to this Email Applet's accounts, or it is gone (a draft that was sent, a mail that was deleted).")));
        }
    }
    Ok(())
}
