//! The synced account list (`accounts.rs`): what each computer does with a row,
//! what `publishAccounts` writes, and that no writer names a column outside
//! `accounts::COLUMNS` or carries a secret.

use super::tests::{run_bound, sql_of};
use super::*;
use rp_applet_guest::testing::set_op_handler;
use rusqlite::Connection;
use std::rc::Rc;

type Reply = Result<Value, (String, String)>;

/// What one computer holds when a method runs.
#[derive(Clone)]
struct World {
    /// `emailAddresses` of this Applet's config.
    config: Value,
    /// Rows of the mail store's `account` table.
    device: Vec<Value>,
    /// The reply of `mail.connProfiles`.
    profiles: Value,
    /// Rows of the synced table `accounts`.
    rows: Vec<Value>,
    /// The Email Applets on this computer: `(id, configJson)`.
    applets: Vec<(&'static str, &'static str)>,
    sync_on: bool,
    /// Drafts of an account that are not saved at the mail provider.
    unsaved_drafts: i64,
    /// Mail of an account that waits to be sent; `None`: the app refuses the read.
    waiting_to_send: Option<i64>,
}

/// What an app that does not open the outbox answers to its read: SQLite's
/// refusal of the first column, as `EmailError::Database` words it (read in
/// Core's source, `email/primitives/sql.rs` and `email/error.rs`; not yet seen
/// in a running app).
const OUTBOX_REFUSED: &str = "Database error: access to outbox.account_id is prohibited";

fn profiles() -> Value {
    json!([
        { "protocol": "imap", "host": "imap.example.com", "port": 993, "security": "tls", "username": "me-user" },
        { "protocol": "smtp", "host": "smtp.example.com", "port": 465, "security": "tls", "username": "me-user" }
    ])
}

fn account(id: i64, email: &str) -> Value {
    json!({ "id": id, "email": email, "display_name": "Me", "provider": "custom", "auth_method": "password", "is_active": 1, "auth_status": "ok", "created_at": "", "updated_at": "" })
}

/// The row `publishAccounts` writes for `account(_, "Me@Example.com")` with `profiles()`.
fn row(listed: i64) -> Value {
    json!({
        "id": "me@example.com", "address": "Me@Example.com", "display_name": "Me", "provider": "custom", "auth_method": "password",
        "imap_host": "imap.example.com", "imap_port": 993, "imap_security": "tls",
        "smtp_host": "smtp.example.com", "smtp_port": 465, "smtp_security": "tls",
        "username": "me-user", "sort_order": 0.0, "listed": listed, "updated_at": 1000
    })
}

fn world() -> World {
    World { config: json!(["Me@Example.com"]), device: vec![account(7, "Me@Example.com")], profiles: profiles(), rows: vec![], applets: vec![], sync_on: true, unsaved_drafts: 0, waiting_to_send: Some(0) }
}

fn lower(v: &Value) -> String {
    v.as_str().unwrap_or("").trim().to_lowercase()
}

fn reply(w: World) -> impl Fn(&str, &Value) -> Reply + 'static {
    move |op, p| {
        let sql = p["sql"].as_str().unwrap_or("");
        match op {
            "resourceDb.migrate" => Ok(json!({ "applied": [] })),
            "resourceDb.batch" => Ok(Value::Null),
            "resourceDb.query" => {
                let wanted: Option<Vec<String>> = if sql.contains("json_each") {
                    Some(serde_json::from_str(p["params"][0].as_str().unwrap()).unwrap())
                } else if sql.contains("WHERE id = ?") {
                    Some(vec![p["params"][0].as_str().unwrap().to_owned()])
                } else {
                    None
                };
                Ok(Value::Array(w.rows.iter().filter(|r| wanted.as_ref().is_none_or(|ids| ids.contains(&lower(&r["id"])))).cloned().collect()))
            }
            "resource.getConfig" => Ok(json!({ "emailAddresses": w.config })),
            "mail.dbQuery" if sql.contains("FROM account WHERE lower(email) IN") => {
                let asked: Vec<String> = p["params"].as_array().unwrap().iter().map(lower).collect();
                let ids: Vec<Value> = w.device.iter().filter(|a| asked.contains(&lower(&a["email"]))).map(|a| json!({ "id": a["id"] })).collect();
                Ok(json!({ "rows": ids }))
            }
            "mail.dbQuery" if sql == SQL_LIST_ACCOUNTS => Ok(json!({ "rows": w.device })),
            "mail.dbQuery" if sql.contains("FROM draft") => Ok(json!({ "rows": [{ "n": w.unsaved_drafts }] })),
            "mail.dbQuery" if sql.contains("FROM outbox") => match w.waiting_to_send {
                Some(n) => Ok(json!({ "rows": [{ "n": n }] })),
                None => Err(("failed".into(), OUTBOX_REFUSED.into())),
            },
            "mail.connProfiles" => Ok(w.profiles.clone()),
            "resources.listByType" => Ok(Value::Array(w.applets.iter().map(|(id, _)| json!({ "id": id })).collect())),
            "resources.get" => {
                let config = w.applets.iter().find(|(id, _)| p["id"] == *id).map(|(_, c)| *c).unwrap_or("{}");
                Ok(json!({ "configJson": config }))
            }
            "resourceSync.status" => Ok(json!({ "enabled": w.sync_on, "state": "idle" })),
            other => panic!("unexpected op {other}"),
        }
    }
}

fn run(verb: &str, params: Value, w: World) -> (Value, Vec<Value>) {
    let (out, calls) = run_bound(verb, params, reply(w));
    (out.unwrap_or_else(|e| panic!("{verb}: {}", e.message)), calls)
}

fn saw(calls: &[Value], op: &str) -> bool {
    calls.iter().any(|c| c["op"] == op)
}

/// Every statement written to the Applet's database, checked as a writer of
/// `accounts` that names its own columns only.
fn statements(calls: &[Value]) -> Vec<Value> {
    let all: Vec<Value> = calls
        .iter()
        .filter(|c| c["op"] == "resourceDb.batch")
        .flat_map(|c| c["params"]["statements"].as_array().unwrap().clone())
        .collect();
    for statement in &all {
        for column in columns_named(statement["sql"].as_str().unwrap()) {
            assert!(accounts::COLUMNS.contains(&column.as_str()), "a writer names the column {column}");
        }
    }
    all
}

fn columns_named(sql: &str) -> Vec<String> {
    if let Some(rest) = sql.strip_prefix("INSERT INTO accounts (") {
        return rest.split(')').next().unwrap().split(',').map(|c| c.trim().to_owned()).collect();
    }
    let rest = sql.strip_prefix("UPDATE accounts SET ").unwrap_or_else(|| panic!("not a writer of accounts: {sql}"));
    let (sets, tail) = rest.split_once(" WHERE ").unwrap();
    assert_eq!(tail, "id = ?");
    sets.split(',').map(|s| s.split('=').next().unwrap().trim().to_owned()).collect()
}

fn state(out: &Value) -> &str {
    out["accounts"][0]["state"].as_str().unwrap()
}

/// An agent may read the list; what writes it, and the removal facts, serve the
/// Applet's own page only.
#[test]
fn only_the_list_is_a_tool() {
    let manifest: Value = serde_json::from_str(include_str!("../../applet.json")).unwrap();
    let tools: Vec<&str> = manifest["tools"].as_array().unwrap().iter().filter_map(Value::as_str).collect();
    assert!(tools.contains(&"@rightplace/email.listSyncedAccounts"));
    for verb in ["publishAccounts", "updateSyncedAccount", "setAccountListed", "accountRemovalFacts"] {
        assert!(!tools.contains(&format!("@rightplace/email.{verb}").as_str()), "{verb}");
        assert!(crate::schema::method(verb).is_some(), "{verb} is declared");
    }
}

// ── state_of ──────────────────────────────────────────────────────────────

#[test]
fn state_of_covers_every_row() {
    // (listed, in config, on this device, another Email Applet here lists it)
    for (listed, in_config, on_device, elsewhere, want) in [
        (true, false, false, false, "adopt"),
        (true, false, true, false, "adopt"),
        (true, false, false, true, "elsewhere"),
        (true, false, true, true, "elsewhere"),
        (true, true, true, false, "connected"),
        (true, true, true, true, "connected"),
        (true, true, false, false, "not_connected"),
        (true, true, false, true, "not_connected"),
        (false, false, false, false, "gone"),
        (false, false, true, false, "gone"),
        (false, false, false, true, "gone"),
        (false, false, true, true, "gone"),
        (false, true, false, false, "drop"),
        (false, true, false, true, "drop"),
        (false, true, true, false, "removed_elsewhere"),
        (false, true, true, true, "removed_elsewhere"),
    ] {
        assert_eq!(accounts::state_of(listed, in_config, on_device, elsewhere), want, "{listed} {in_config} {on_device} {elsewhere}");
    }
}

// ── listSyncedAccounts ────────────────────────────────────────────────────

#[test]
fn list_returns_the_settings_and_the_state() {
    let (out, _) = run("listSyncedAccounts", json!({}), World { rows: vec![row(1)], ..world() });
    assert_eq!(out, json!({ "syncOn": true, "accounts": [{
        "address": "Me@Example.com", "displayName": "Me", "provider": "custom", "authMethod": "password",
        "imapHost": "imap.example.com", "imapPort": 993, "imapSecurity": "tls",
        "smtpHost": "smtp.example.com", "smtpPort": 465, "smtpSecurity": "tls",
        "username": "me-user", "listed": true, "state": "connected"
    }] }));
    let (out, _) = run("listSyncedAccounts", json!({}), World { rows: vec![row(1)], device: vec![], sync_on: false, ..world() });
    assert_eq!((out["syncOn"].clone(), state(&out)), (json!(false), "not_connected"));
    let (out, _) = run("listSyncedAccounts", json!({}), World { rows: vec![row(0)], ..world() });
    assert_eq!((out["accounts"][0]["listed"].clone(), state(&out)), (json!(false), "removed_elsewhere"));
    let (out, _) = run("listSyncedAccounts", json!({}), World { rows: vec![row(0)], device: vec![], ..world() });
    assert_eq!(state(&out), "drop");
}

#[test]
fn list_reads_elsewhere_only_when_needed() {
    let (_, calls) = run("listSyncedAccounts", json!({}), World { rows: vec![row(1)], ..world() });
    assert!(!saw(&calls, "resources.listByType"));
    // A row that was taken out decides nothing either.
    let (_, calls) = run("listSyncedAccounts", json!({}), World { rows: vec![row(0)], config: json!([]), ..world() });
    assert!(!saw(&calls, "resources.listByType"));
    let (_, calls) = run("listSyncedAccounts", json!({}), World { rows: vec![row(1)], config: json!([]), ..world() });
    assert!(saw(&calls, "resources.listByType"));
}

#[test]
fn list_leaves_out_this_resource() {
    let lists_it = r#"{"emailAddresses":["ME@example.com"]}"#;
    let w = World { rows: vec![row(1)], config: json!([]), device: vec![], applets: vec![("res-1", lists_it)], ..world() };
    let (out, calls) = run("listSyncedAccounts", json!({}), w.clone());
    assert_eq!(state(&out), "adopt");
    assert!(!saw(&calls, "resources.get"), "this Applet's own config is not read as another Applet's");
    let (out, _) = run("listSyncedAccounts", json!({}), World { applets: vec![("res-1", "{}"), ("res-2", lists_it)], ..w });
    assert_eq!(state(&out), "elsewhere");
}

#[test]
fn the_methods_run_without_an_account_here() {
    let empty = World { config: json!([]), device: vec![], rows: vec![row(1)], ..world() };
    let (out, _) = run("listSyncedAccounts", json!({}), empty.clone());
    assert_eq!((out["accounts"].as_array().unwrap().len(), state(&out)), (1, "adopt"));
    let (out, calls) = run("publishAccounts", json!({}), empty.clone());
    assert_eq!(out, json!({ "written": 0 }));
    assert!(statements(&calls).is_empty());
    let (out, _) = run("setAccountListed", json!({ "address": "me@example.com", "listed": false }), empty);
    assert_eq!(out, json!({ "ok": true }));
}

#[test]
fn a_failing_read_is_returned_and_nothing_is_guessed() {
    let (out, _) = run_bound("listSyncedAccounts", json!({}), |op, p| match op {
        "resourceSync.status" => Err(("failed".into(), "no status".into())),
        _ => reply(World { rows: vec![row(1)], ..world() })(op, p),
    });
    assert_eq!(out.unwrap_err().message, "no status");
}

/// What 1.0.0-rc.21 answers a method that asks for the sync status (seen in its log, 2026-12-25).
#[test]
fn list_says_unknown_when_the_app_does_not_let_a_method_ask_for_the_sync_status() {
    let (out, _) = run_bound("listSyncedAccounts", json!({}), |op, p| match op {
        "resourceSync.status" => Err(("stale_context".into(), "privileged host operation is not admitted".into())),
        _ => reply(World { rows: vec![row(1)], ..world() })(op, p),
    });
    let out = out.unwrap();
    assert_eq!((out["syncOn"].clone(), state(&out)), (Value::Null, "connected"));
}

#[test]
fn the_account_list_needs_an_applet() {
    set_op_handler(|op, _| panic!("unexpected op {op}"));
    let ctx = Ctx { applet_id: APPLET_ID.to_owned(), resource_id: None };
    for (verb, params) in [("listSyncedAccounts", json!({})), ("publishAccounts", json!({})), ("setAccountListed", json!({ "address": "a@b.c", "listed": false }))] {
        let err = handler(verb).unwrap()(&ctx, params).unwrap_err();
        assert_eq!(err.code.as_deref(), Some(table::NEEDS_APPLET), "{verb}");
    }
    // The two that name an account are refused as every mail method is.
    for verb in ["updateSyncedAccount", "accountRemovalFacts"] {
        let err = handler(verb).unwrap()(&ctx, json!({})).unwrap_err();
        assert_eq!(err.code.as_deref(), Some(scope::ACCOUNT_REQUIRED), "{verb}");
    }
}

// ── publishAccounts ───────────────────────────────────────────────────────

#[test]
fn publish_inserts_a_new_account() {
    let (out, calls) = run("publishAccounts", json!({}), world());
    assert_eq!(out, json!({ "written": 1 }));
    assert_eq!(calls.iter().filter(|c| c["op"] == "resourceDb.batch").count(), 1);
    let written = statements(&calls);
    assert_eq!(written.len(), 1);
    assert_eq!(
        written[0]["sql"],
        "INSERT INTO accounts (id, address, display_name, provider, auth_method, imap_host, imap_port, imap_security, smtp_host, smtp_port, smtp_security, username, sort_order, listed, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    let params = written[0]["params"].as_array().unwrap();
    assert_eq!(params[..14], json!(["me@example.com", "Me@Example.com", "Me", "custom", "password", "imap.example.com", 993, "tls", "smtp.example.com", 465, "tls", "me-user", 0, 1]).as_array().unwrap()[..]);
    assert!(params[14].as_i64().is_some());
    // Only the Applet's own accounts are asked for their settings.
    let asked: Vec<&Value> = calls.iter().filter(|c| c["op"] == "mail.connProfiles").map(|c| &c["params"]).collect();
    assert_eq!(asked, [&json!({ "accountId": 7 })]);
}

#[test]
fn publish_writes_nothing_when_nothing_differs() {
    let (out, calls) = run("publishAccounts", json!({}), World { rows: vec![row(1)], ..world() });
    assert_eq!(out, json!({ "written": 0 }));
    assert!(!saw(&calls, "resourceDb.batch"));
    assert!(!saw(&calls, "mail.connProfiles"), "an account that has its row is not read again");
}

/// Two computers that both have the account connected: neither writes its own
/// name, settings or order over the other's by comparing.
#[test]
fn publish_never_changes_an_existing_row() {
    let mut other = row(1);
    other["display_name"] = json!("Me at work");
    other["imap_host"] = json!("other.example.com");
    other["sort_order"] = json!(4.0);
    let (out, calls) = run("publishAccounts", json!({}), World { rows: vec![other], ..world() });
    assert_eq!(out, json!({ "written": 0 }));
    assert!(!saw(&calls, "resourceDb.batch"));
}

#[test]
fn publish_places_a_new_account_as_the_config_does() {
    let w = World {
        config: json!(["work@example.org", " ME@example.com ", "me@example.com"]),
        device: vec![account(7, "Me@Example.com"), account(8, "work@example.org")],
        ..world()
    };
    let (_, calls) = run("publishAccounts", json!({}), w);
    let written = statements(&calls);
    let placed: Vec<(Value, Value)> = written.iter().map(|s| (s["params"][0].clone(), s["params"][12].clone())).collect();
    assert_eq!(placed, [(json!("me@example.com"), json!(1)), (json!("work@example.org"), json!(0))]);
    assert!(written.iter().all(|s| sql_of(&json!({ "params": s })).starts_with("INSERT INTO accounts")));
}

#[test]
fn publish_leaves_a_removed_row() {
    let mut removed = row(0);
    removed["imap_host"] = json!("old.example.com");
    let (out, calls) = run("publishAccounts", json!({}), World { rows: vec![removed], ..world() });
    assert_eq!(out, json!({ "written": 0 }));
    assert!(!saw(&calls, "resourceDb.batch"));
}

#[test]
fn publish_skips_an_address_not_on_this_device() {
    let (out, calls) = run("publishAccounts", json!({}), World { config: json!(["me@example.com", "away@example.org"]), ..world() });
    assert_eq!(out, json!({ "written": 1 }));
    let written = statements(&calls);
    assert_eq!(written.len(), 1);
    assert_eq!(written[0]["params"][0], "me@example.com");
}

#[test]
fn publish_leaves_out_an_account_of_another_applet() {
    let w = World { device: vec![account(7, "Me@Example.com"), account(9, "other@example.net")], ..world() };
    let (_, calls) = run("publishAccounts", json!({}), w);
    assert_eq!(statements(&calls).len(), 1);
    assert_eq!(calls.iter().filter(|c| c["op"] == "mail.connProfiles").count(), 1);
}

#[test]
fn publish_takes_a_missing_profile_as_no_setting() {
    let smtp_only = json!([{ "protocol": "smtp", "host": "smtp.example.com", "port": 587, "security": "starttls", "username": "smtp-user" }]);
    let (_, calls) = run("publishAccounts", json!({}), World { profiles: smtp_only, ..world() });
    let written = statements(&calls);
    assert_eq!(written[0]["params"].as_array().unwrap()[5..12], json!([null, null, null, "smtp.example.com", 587, "starttls", "smtp-user"]).as_array().unwrap()[..]);
}

// ── updateSyncedAccount ───────────────────────────────────────────────────

#[test]
fn update_writes_only_a_changed_setting() {
    let mut old = row(1);
    old["imap_host"] = json!("old.example.com");
    // Order and whether it is listed are not this method's to write.
    old["sort_order"] = json!(4.0);
    let (out, calls) = run("updateSyncedAccount", json!({ "accountId": 7 }), World { rows: vec![old], ..world() });
    assert_eq!(out, json!({ "written": 1 }));
    let written = statements(&calls);
    assert_eq!(written.len(), 1);
    assert_eq!(written[0]["sql"], "UPDATE accounts SET imap_host = ?, updated_at = ? WHERE id = ?");
    let params = written[0]["params"].as_array().unwrap();
    assert_eq!((params[0].clone(), params[2].clone()), (json!("imap.example.com"), json!("me@example.com")));
    assert!(params[1].as_i64().unwrap() > 1000);
}

#[test]
fn update_writes_a_row_that_was_taken_out_without_listing_it() {
    let mut old = row(0);
    old["display_name"] = json!("Old name");
    let (_, calls) = run("updateSyncedAccount", json!({ "accountId": 7 }), World { rows: vec![old], ..world() });
    assert_eq!(statements(&calls)[0]["sql"], "UPDATE accounts SET display_name = ?, updated_at = ? WHERE id = ?");
}

#[test]
fn a_connect_does_not_write_the_display_name() {
    // The name and a server differ: a connect writes the server only.
    let mut old = row(1);
    old["display_name"] = json!("Newer name");
    old["imap_host"] = json!("old.example.com");
    let (out, calls) = run("updateSyncedAccount", json!({ "accountId": 7, "fields": "connection" }), World { rows: vec![old], ..world() });
    assert_eq!(out, json!({ "written": 1 }));
    assert_eq!(statements(&calls)[0]["sql"], "UPDATE accounts SET imap_host = ?, updated_at = ? WHERE id = ?");

    // Only the name differs: nothing is written.
    let mut named = row(1);
    named["display_name"] = json!("Newer name");
    let (out, calls) = run("updateSyncedAccount", json!({ "accountId": 7, "fields": "connection" }), World { rows: vec![named.clone()], ..world() });
    assert_eq!(out, json!({ "written": 0 }));
    assert!(!saw(&calls, "resourceDb.batch"));

    // A saved edit ("all", or nothing said) does write the name.
    for params in [json!({ "accountId": 7, "fields": "all" }), json!({ "accountId": 7 })] {
        let (_, calls) = run("updateSyncedAccount", params, World { rows: vec![named.clone()], ..world() });
        assert_eq!(statements(&calls)[0]["sql"], "UPDATE accounts SET display_name = ?, updated_at = ? WHERE id = ?");
    }
}

#[test]
fn a_connect_writes_a_missing_row_whole() {
    let (out, calls) = run("updateSyncedAccount", json!({ "accountId": 7, "fields": "connection" }), world());
    assert_eq!(out, json!({ "written": 1 }));
    let sql = statements(&calls)[0]["sql"].as_str().unwrap().to_owned();
    assert!(sql.starts_with("INSERT INTO accounts (id, address,") && sql.contains("display_name"));
}

#[test]
fn update_refuses_an_unknown_fields_word() {
    let (out, calls) = run_bound("updateSyncedAccount", json!({ "accountId": 7, "fields": "name" }), reply(world()));
    assert_eq!(out.unwrap_err().code.as_deref(), Some(table::INVALID_VALUE));
    assert!(!saw(&calls, "resourceDb.batch"));
}

#[test]
fn update_writes_nothing_when_nothing_differs() {
    let mut equal = row(1);
    equal["sort_order"] = json!(4.0);
    equal["address"] = json!("me@example.com");
    let (out, calls) = run("updateSyncedAccount", json!({ "accountId": 7 }), World { rows: vec![equal], ..world() });
    assert_eq!(out, json!({ "written": 0 }));
    assert!(!saw(&calls, "resourceDb.batch"));
}

#[test]
fn update_inserts_a_missing_row() {
    let w = World { config: json!(["work@example.org", "me@example.com"]), ..world() };
    let (out, calls) = run("updateSyncedAccount", json!({ "accountId": 7 }), w);
    assert_eq!(out, json!({ "written": 1 }));
    let written = statements(&calls);
    assert_eq!(written.len(), 1);
    assert!(written[0]["sql"].as_str().unwrap().starts_with("INSERT INTO accounts (id, address,"));
    let params = written[0]["params"].as_array().unwrap();
    assert_eq!((params[0].clone(), params[12].clone(), params[13].clone()), (json!("me@example.com"), json!(1), json!(1)));
}

#[test]
fn update_fills_in_the_only_account() {
    let (out, calls) = run("updateSyncedAccount", json!({}), world());
    assert_eq!(out, json!({ "written": 1 }));
    assert_eq!(calls.iter().find(|c| c["op"] == "mail.connProfiles").unwrap()["params"], json!({ "accountId": 7 }));
}

#[test]
fn update_refuses_an_account_of_another_applet() {
    let w = World { device: vec![account(7, "Me@Example.com"), account(9, "other@example.net")], ..world() };
    let (out, calls) = run_bound("updateSyncedAccount", json!({ "accountId": 9 }), reply(w));
    assert_eq!(out.unwrap_err().code.as_deref(), Some(scope::NOT_IN_ACCOUNT));
    assert!(!saw(&calls, "resourceDb.batch"));
    assert!(!saw(&calls, "mail.connProfiles"));
}

// ── accountRemovalFacts ───────────────────────────────────────────────────

#[test]
fn removal_facts_counts_drafts_and_waiting_mail() {
    let (out, calls) = run("accountRemovalFacts", json!({ "accountId": 7 }), World { unsaved_drafts: 2, waiting_to_send: Some(4), ..world() });
    assert_eq!(out, json!({ "unsavedDrafts": 2, "waitingToSend": 4 }));
    let drafts = calls.iter().find(|c| sql_of(c).contains("FROM draft")).unwrap();
    assert_eq!(sql_of(drafts), "SELECT COUNT(*) AS n FROM draft WHERE account_id = ? AND remote_sync_state <> 'synced'");
    assert_eq!(drafts["params"]["params"], json!([7]));
    // Exactly the four states, and no column of the outbox but the two an Applet may read.
    let outbox = calls.iter().find(|c| sql_of(c).contains("FROM outbox")).unwrap();
    assert_eq!(sql_of(outbox), "SELECT COUNT(*) AS n FROM outbox WHERE account_id = ? AND state IN ('queued','sending','delivery_uncertain','failed')");
    assert_eq!(outbox["params"]["params"], json!([7]));
    assert!(statements(&calls).is_empty());
}

#[test]
fn removal_facts_says_unknown_when_the_app_cannot_count() {
    let (out, _) = run("accountRemovalFacts", json!({ "accountId": 7 }), World { unsaved_drafts: 2, waiting_to_send: None, ..world() });
    assert_eq!(out, json!({ "unsavedDrafts": 2, "waitingToSend": null }));
    // SQLite's other wording of a refusal, for a statement that reads no column.
    let (out, _) = run_bound("accountRemovalFacts", json!({ "accountId": 7 }), |op, p| match op {
        "mail.dbQuery" if p["sql"].as_str().unwrap().contains("FROM outbox") => Err(("failed".into(), "Database error: not authorized".into())),
        _ => reply(world())(op, p),
    });
    assert_eq!(out.unwrap()["waitingToSend"], Value::Null);
}

#[test]
fn removal_facts_fail_when_a_read_fails() {
    // Any failure that is not the guard's refusal, and any failure of the drafts read.
    let failing = |table: &'static str, message: &'static str| {
        run_bound("accountRemovalFacts", json!({ "accountId": 7 }), move |op, p| match op {
            "mail.dbQuery" if p["sql"].as_str().unwrap().contains(table) => Err(("failed".into(), message.into())),
            _ => reply(world())(op, p),
        })
        .0
        .unwrap_err()
        .message
    };
    assert_eq!(failing("FROM outbox", "Mail database not open"), "Mail database not open");
    assert_eq!(failing("FROM draft", "Mail database not open"), "Mail database not open");
    assert_eq!(failing("FROM draft", OUTBOX_REFUSED), OUTBOX_REFUSED);
}

#[test]
fn removal_facts_refuse_an_account_of_another_applet() {
    let w = World { device: vec![account(7, "Me@Example.com"), account(9, "other@example.net")], ..world() };
    let (out, calls) = run_bound("accountRemovalFacts", json!({ "accountId": 9 }), reply(w));
    assert_eq!(out.unwrap_err().code.as_deref(), Some(scope::NOT_IN_ACCOUNT));
    assert!(calls.iter().all(|c| !sql_of(c).contains("FROM outbox") && !sql_of(c).contains("FROM draft")));
}

// ── no secret ─────────────────────────────────────────────────────────────

#[test]
fn no_writer_writes_a_secret() {
    let mut leaky = profiles();
    for entry in leaky.as_array_mut().unwrap() {
        entry["password"] = json!("S3CRET");
        entry["keychainRef"] = json!("K3Y");
        entry["token"] = json!("T0K");
    }
    let mut leaky_account = account(7, "Me@Example.com");
    leaky_account["refresh_token"] = json!("R3FRESH");
    leaky_account["client_secret"] = json!("CL13NT");
    let mut old = row(1);
    old["smtp_host"] = json!("old.example.com");
    // An INSERT by each writer, and the UPDATE.
    for (verb, rows) in [("publishAccounts", vec![]), ("updateSyncedAccount", vec![]), ("updateSyncedAccount", vec![old])] {
        let w = World { profiles: leaky.clone(), device: vec![leaky_account.clone()], rows, ..world() };
        let (_, calls) = run(verb, json!({}), w);
        let written = statements(&calls);
        assert_eq!(written.len(), 1, "{verb}");
        let text = serde_json::to_string(&written).unwrap();
        // `auth_method` holds the word "password" (how the account signs in), so
        // the key `password` itself is covered by the column check of `statements`.
        for secret in ["S3CRET", "K3Y", "T0K", "R3FRESH", "CL13NT", "keychainRef", "token", "secret"] {
            assert!(!text.contains(secret), "{verb}: {secret} was written: {text}");
        }
    }
}

// ── setAccountListed ──────────────────────────────────────────────────────

#[test]
fn set_listed_updates_an_existing_row() {
    for (listed, flag) in [(false, 0), (true, 1)] {
        let (out, calls) = run("setAccountListed", json!({ "address": " Me@Example.com ", "listed": listed }), World { rows: vec![row(1)], ..world() });
        assert_eq!(out, json!({ "ok": true }));
        let written = statements(&calls);
        assert_eq!(written.len(), 1);
        assert_eq!(written[0]["sql"], "UPDATE accounts SET listed = ?, updated_at = ? WHERE id = ?");
        let params = written[0]["params"].as_array().unwrap();
        assert_eq!((params[0].clone(), params[2].clone()), (json!(flag), json!("me@example.com")));
        assert!(params[1].as_i64().unwrap() > 1000);
    }
}

#[test]
fn set_listed_false_inserts_a_missing_row() {
    let (_, calls) = run("setAccountListed", json!({ "address": "Probe@Example.com", "listed": false }), world());
    let written = statements(&calls);
    assert_eq!(written.len(), 1);
    assert_eq!(written[0]["sql"], "INSERT INTO accounts (id, address, listed, updated_at) VALUES (?, ?, ?, ?)");
    assert_eq!(written[0]["params"].as_array().unwrap()[..3], json!(["probe@example.com", "Probe@Example.com", 0]).as_array().unwrap()[..]);
}

#[test]
fn set_listed_true_on_a_missing_row_writes_nothing() {
    let (out, calls) = run("setAccountListed", json!({ "address": "me@example.com", "listed": true }), world());
    assert_eq!(out, json!({ "ok": true }));
    assert!(!saw(&calls, "resourceDb.batch"));
}

// ── on a real SQLite ──────────────────────────────────────────────────────

/// One computer: a mail store with `accounts`, and the Applet's own database
/// `own`, which stands for the synced one.
fn computer(own: Rc<Connection>, config: Value, accounts: &'static [(i64, &'static str)]) -> Ctx {
    use super::table_tests::run as sqlite;
    set_op_handler(move |op, p| {
        let sql = p["sql"].as_str().unwrap_or("");
        let fail = |e: String| ("failed".to_owned(), e);
        match op {
            "resource.getConfig" => Ok(json!({ "emailAddresses": config })),
            "resources.listByType" => Ok(json!([])),
            "resourceSync.status" => Ok(json!({ "enabled": true })),
            "mail.connProfiles" => Ok(profiles()),
            "mail.dbQuery" if sql.contains("lower(email) IN") => {
                let asked: Vec<String> = p["params"].as_array().unwrap().iter().map(lower).collect();
                Ok(json!({ "rows": accounts.iter().filter(|(_, e)| asked.contains(&e.to_lowercase())).map(|(id, _)| json!({ "id": id })).collect::<Vec<_>>() }))
            }
            "mail.dbQuery" => Ok(json!({ "rows": accounts.iter().map(|(id, e)| account(*id, e)).collect::<Vec<_>>() })),
            "resourceDb.migrate" => {
                own.execute_batch("CREATE TABLE IF NOT EXISTS applied (id TEXT PRIMARY KEY)").unwrap();
                for m in p["migrations"].as_array().unwrap() {
                    if sqlite(&own, "SELECT 1 FROM applied WHERE id = ?", &json!([m["id"]])).unwrap().is_empty() {
                        own.execute_batch(m["sql"].as_str().unwrap()).unwrap();
                        sqlite(&own, "INSERT INTO applied VALUES (?)", &json!([m["id"]])).unwrap();
                    }
                }
                Ok(Value::Null)
            }
            "resourceDb.query" => sqlite(&own, sql, &p["params"]).map(Value::Array).map_err(fail),
            "resourceDb.batch" => {
                for s in p["statements"].as_array().unwrap() {
                    sqlite(&own, s["sql"].as_str().unwrap(), &s["params"]).map_err(fail)?;
                }
                Ok(Value::Null)
            }
            other => panic!("unexpected op {other}"),
        }
    });
    Ctx { applet_id: APPLET_ID.to_owned(), resource_id: Some("res-1".into()) }
}

fn call(ctx: &Ctx, verb: &str, params: Value) -> Value {
    handler(verb).unwrap()(ctx, params).unwrap_or_else(|e| panic!("{verb}: {}", e.message))
}

fn states(ctx: &Ctx) -> Vec<(String, String)> {
    call(ctx, "listSyncedAccounts", json!({}))["accounts"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| (a["address"].as_str().unwrap().to_owned(), a["state"].as_str().unwrap().to_owned()))
        .collect()
}

/// The statements run on SQLite, and the list reads as the two computers of one
/// person would see it (the database is shared here, as after a sync).
#[test]
fn two_computers_read_one_list() {
    let own = Rc::new(Connection::open_in_memory().unwrap());
    let pair = |a: &str, s: &str| (a.to_owned(), s.to_owned());
    const FIRST: &[(i64, &str)] = &[(7, "Me@Example.com"), (8, "work@example.org")];

    // Computer 1 has both accounts and publishes them; a second publish writes nothing.
    let one = computer(own.clone(), json!(["work@example.org", "me@example.com"]), FIRST);
    assert_eq!(call(&one, "publishAccounts", json!({})), json!({ "written": 2 }));
    assert_eq!(call(&one, "publishAccounts", json!({})), json!({ "written": 0 }));
    assert_eq!(states(&one), [pair("work@example.org", "connected"), pair("Me@Example.com", "connected")]);
    // The table columns of the same database are untouched by migration 002.
    assert_eq!(call(&one, "listTableColumns", json!({})), json!([]));

    // Computer 2 has nothing: both are to be adopted, with their settings.
    let two = computer(own.clone(), json!([]), &[]);
    assert_eq!(states(&two), [pair("work@example.org", "adopt"), pair("Me@Example.com", "adopt")]);
    let listed = call(&two, "listSyncedAccounts", json!({}));
    assert_eq!((listed["accounts"][1]["imapHost"].clone(), listed["accounts"][1]["imapPort"].clone()), (json!("imap.example.com"), json!(993)));
    assert_eq!(call(&two, "publishAccounts", json!({})), json!({ "written": 0 }));
    // Adopted, not connected here.
    let two = computer(own.clone(), json!(["work@example.org", "me@example.com"]), &[]);
    assert_eq!(states(&two), [pair("work@example.org", "not_connected"), pair("Me@Example.com", "not_connected")]);

    // Computer 1 takes one out of the Applet on all computers.
    let one = computer(own.clone(), json!(["work@example.org"]), &[(8, "work@example.org")]);
    call(&one, "setAccountListed", json!({ "address": "me@example.com", "listed": false }));
    assert_eq!(states(&one), [pair("work@example.org", "connected"), pair("Me@Example.com", "gone")]);
    // Computer 2 never connected it: it drops the address. Had it connected it: it asks.
    let two = computer(own.clone(), json!(["work@example.org", "me@example.com"]), &[]);
    assert_eq!(states(&two)[1], pair("Me@Example.com", "drop"));
    let two = computer(own.clone(), json!(["work@example.org", "me@example.com"]), &[(3, "me@example.com")]);
    assert_eq!(states(&two)[1], pair("Me@Example.com", "removed_elsewhere"));
    // Its publish does not put the row back; Keep does.
    assert_eq!(call(&two, "publishAccounts", json!({})), json!({ "written": 0 }));
    call(&two, "setAccountListed", json!({ "address": "me@example.com", "listed": true }));
    assert_eq!(states(&two)[1], pair("Me@Example.com", "connected"));
    // Connected here with the same settings: nothing to write. The address stays as first published.
    assert_eq!(call(&two, "updateSyncedAccount", json!({ "accountId": 3 })), json!({ "written": 0 }));

    // A removal of an address that was never published travels as a row of its own.
    call(&two, "setAccountListed", json!({ "address": "Probe@Example.com", "listed": false }));
    let probe = call(&two, "listSyncedAccounts", json!({}))["accounts"].as_array().unwrap().iter().find(|a| a["address"] == "Probe@Example.com").cloned().unwrap();
    assert_eq!((probe["listed"].clone(), probe["state"].clone(), probe["imapHost"].clone()), (json!(false), json!("gone"), Value::Null));
    // Nothing but the declared columns exists in the table.
    let columns: Vec<String> = super::table_tests::run(&own, "SELECT name FROM pragma_table_info('accounts')", &json!([])).unwrap().iter().map(|r| r["name"].as_str().unwrap().to_owned()).collect();
    assert_eq!(columns, accounts::COLUMNS);
}
