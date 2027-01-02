//! The table view's SQL on a real SQLite: one mail store and one Applet
//! database, reached through the same ops as in Core.

use super::*;
use rp_applet_guest::testing::set_op_handler;
use rusqlite::{params_from_iter, types::Value as Sql, types::ValueRef, Connection};
use std::rc::Rc;

pub(crate) const MAIL: &str = "
CREATE TABLE account (id INTEGER PRIMARY KEY, email TEXT, display_name TEXT, provider TEXT, auth_method TEXT, is_active INTEGER, auth_status TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE mailbox (id INTEGER PRIMARY KEY, account_id INTEGER);
CREATE TABLE thread (id INTEGER PRIMARY KEY, account_id INTEGER, gmail_thread_id TEXT);
CREATE TABLE thread_mailbox (thread_id INTEGER, mailbox_id INTEGER, msg_count INTEGER, latest_date TEXT, snippet TEXT, has_unread INTEGER, is_flagged INTEGER, from_name TEXT, from_address TEXT, subject TEXT, PRIMARY KEY(thread_id, mailbox_id));
CREATE TABLE message (id INTEGER PRIMARY KEY, account_id INTEGER, thread_id INTEGER, message_id TEXT, date TEXT, snippet TEXT, body_fetched INTEGER, has_attachments INTEGER, to_addresses TEXT, category TEXT, cc_addresses TEXT, bcc_addresses TEXT, from_address TEXT, from_name TEXT, in_reply_to TEXT, \"references\" TEXT, subject TEXT, reply_to TEXT, header_hash TEXT, raw_size INTEGER, gmail_message_id TEXT, gmail_thread_id TEXT, created_at TEXT, updated_at TEXT, category_source TEXT);
CREATE TABLE message_mailbox (message_id INTEGER, mailbox_id INTEGER, is_seen INTEGER);
CREATE TABLE tag (id INTEGER PRIMARY KEY, account_id INTEGER, name TEXT, color TEXT);
CREATE TABLE message_tag (message_id INTEGER, tag_id INTEGER);
CREATE VIRTUAL TABLE message_fts USING fts5(subject, from_name);
CREATE TABLE attachment (id INTEGER PRIMARY KEY, message_id INTEGER);
CREATE TABLE draft (id INTEGER PRIMARY KEY, account_id INTEGER);
CREATE TABLE draft_attachment (id INTEGER PRIMARY KEY, draft_id INTEGER);
INSERT INTO account (id, email) VALUES (1, 'Me@Example.com'), (2, 'work@example.org'), (9, 'other@example.net');
INSERT INTO mailbox VALUES (90, 9);
INSERT INTO attachment VALUES (1, 100), (2, 900);
INSERT INTO draft VALUES (5, 1), (6, 9);
INSERT INTO draft_attachment VALUES (1, NULL), (2, 5), (3, 6);
INSERT INTO mailbox VALUES (3, 1);
INSERT INTO thread VALUES (10, 1, 'G10'), (11, 1, NULL), (12, 1, 'G12');
INSERT INTO thread_mailbox VALUES
 (10, 3, 1, '2026-12-01T10:00:00+00:00', 'old', 1, 0, 'Acme Billing', 'billing@acme.com', 'Invoice 100%'),
 (11, 3, 2, '2026-12-05T10:00:00+00:00', 'mid', 0, 1, 'bob', 'bob@example.net', 'Lunch'),
 (12, 3, 7, '2026-12-09T10:00:00+00:00', 'new', 0, 0, NULL, 'news@paper.com', 'Weekly');
INSERT INTO message (id, account_id, thread_id, message_id, date, snippet, body_fetched, has_attachments, to_addresses, category) VALUES
 (100, 1, 10, '<a@x>', '2026-12-01T10:00:00+00:00', 'body ten', 1, 1, '[\"me@example.com\"]', 'person'),
 (110, 1, 11, '<b1@x>', '2026-12-04T10:00:00+00:00', 'first', 1, 0, '[\"team@example.com\"]', 'person'),
 (111, 1, 11, '<b2@x>', '2026-12-05T10:00:00+00:00', 'second', 0, 0, '[\"me@example.com\"]', 'person'),
 (120, 1, 12, '<c@x>', '2026-12-09T10:00:00+00:00', 'news', 0, 0, '[\"me@example.com\"]', 'newsletter');
UPDATE message SET cc_addresses = '[\"boss@example.com\"]', from_address = 'Billing@acme.com', from_name = 'Acme Billing' WHERE id = 100;
UPDATE message SET from_address = 'me@example.com' WHERE id = 110;
INSERT INTO message (id, account_id, thread_id) VALUES (900, 9, 99);
INSERT INTO message_mailbox (message_id, mailbox_id) VALUES (100, 3), (110, 3), (111, 3), (120, 3);
INSERT INTO tag VALUES (5, 1, 'Client', NULL);
INSERT INTO message_tag VALUES (100, 5);
INSERT INTO message_fts(rowid, subject, from_name) VALUES (100, 'Invoice 100%', 'Acme'), (110, 'Lunch', 'bob'), (120, 'Weekly', NULL);
ALTER TABLE mailbox ADD COLUMN name TEXT;
ALTER TABLE mailbox ADD COLUMN role TEXT;
ALTER TABLE mailbox ADD COLUMN total_messages INTEGER;
ALTER TABLE message_mailbox ADD COLUMN uid INTEGER;
UPDATE mailbox SET role = 'inbox', name = 'INBOX', total_messages = 4 WHERE id = 3;
UPDATE message_mailbox SET uid = message_id;
";

pub(crate) fn run(conn: &Connection, sql: &str, params: &Value) -> Result<Vec<Value>, String> {
    let args: Vec<Sql> = params
        .as_array()
        .into_iter()
        .flatten()
        .map(|v| match v {
            Value::Null => Sql::Null,
            Value::String(s) => Sql::Text(s.clone()),
            Value::Bool(b) => Sql::Integer(*b as i64),
            Value::Number(n) => n.as_i64().map(Sql::Integer).unwrap_or_else(|| Sql::Real(n.as_f64().unwrap())),
            other => panic!("not a scalar: {other}"),
        })
        .collect();
    let mut stmt = conn.prepare(sql).map_err(|e| format!("{e}: {sql}"))?;
    let names: Vec<String> = stmt.column_names().iter().map(|n| n.to_string()).collect();
    let mut rows = stmt.query(params_from_iter(args)).map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let mut o = Map::new();
        for (i, name) in names.iter().enumerate() {
            o.insert(name.clone(), match row.get_ref(i).unwrap() {
                ValueRef::Null => Value::Null,
                ValueRef::Integer(n) => json!(n),
                ValueRef::Real(n) => json!(n),
                ValueRef::Text(t) => json!(String::from_utf8_lossy(t)),
                ValueRef::Blob(_) => panic!("blob"),
            });
        }
        out.push(Value::Object(o));
    }
    Ok(out)
}

fn applet() -> Ctx {
    applet_of(json!(["me@example.com"]))
}

fn applet_of(addresses: Value) -> Ctx {
    applet_with(addresses, "")
}

fn applet_with(addresses: Value, more: &str) -> Ctx {
    let mail = Connection::open_in_memory().unwrap();
    mail.execute_batch(MAIL).unwrap();
    mail.execute_batch(more).unwrap();
    let own = Connection::open_in_memory().unwrap();
    let (mail, own) = (Rc::new(mail), Rc::new(own));
    set_op_handler(move |op, p| {
        let sql = p["sql"].as_str().unwrap_or("");
        let fail = |e: String| ("failed".to_owned(), e);
        match op {
            "resource.getConfig" => Ok(json!({ "emailAddresses": addresses })),
            "resources.listByType" => Ok(json!([])),
            "mail.saveAttachment" | "mail.removeDraftAttachment" | "mail.syncMailbox" | "mail.fetchBody" | "mail.connProfiles" => Ok(p.clone()),
            "mail.serverSearch" => Ok(json!([])),
            "mail.dbQuery" => run(&mail, sql, &p["params"]).map(|rows| json!({ "rows": rows })).map_err(fail),
            "resourceDb.migrate" => {
                // A ledger by id, as Core keeps one: each migration runs once.
                own.execute_batch("CREATE TABLE IF NOT EXISTS applied (id TEXT PRIMARY KEY)").unwrap();
                for m in p["migrations"].as_array().unwrap() {
                    if run(&own, "SELECT 1 FROM applied WHERE id = ?", &json!([m["id"]])).unwrap().is_empty() {
                        own.execute_batch(m["sql"].as_str().unwrap()).unwrap();
                        run(&own, "INSERT INTO applied VALUES (?)", &json!([m["id"]])).unwrap();
                    }
                }
                Ok(Value::Null)
            }
            "resourceDb.query" => run(&own, sql, &p["params"]).map(Value::Array).map_err(fail),
            "resourceDb.batch" => {
                for s in p["statements"].as_array().unwrap() {
                    run(&own, s["sql"].as_str().unwrap(), &s["params"]).map_err(fail)?;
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

fn ids(ctx: &Ctx, filters: Value, sort: Value) -> Vec<i64> {
    let mut params = json!({ "mailboxId": 3, "filters": filters });
    if !sort.is_null() {
        params["sort"] = sort;
    }
    let out = call(ctx, "listTable", params);
    let ids: Vec<i64> = out["threads"].as_array().unwrap().iter().map(|t| t["id"].as_i64().unwrap()).collect();
    assert_eq!(out["total"], json!(ids.len()));
    ids
}

fn one(column: &str, value: &str) -> Value {
    json!([{ "columnId": column, "value": value }])
}

#[test]
fn built_in_filters_cover_the_whole_mailbox() {
    let ctx = applet();
    for (column, value, want) in [
        ("from", "ACME", vec![10]),
        ("subject", "100%", vec![10]),
        ("subject", "1%0", vec![]),
        ("to", "team@", vec![11]),
        ("cc", "BOSS@", vec![10]),
        ("bcc", "boss@", vec![]),
        ("status", "Unread", vec![10]),
        ("status", "Unread|Read", vec![12, 11, 10]),
        ("pinned", "Pinned", vec![11]),
        ("attachments", "No attachment", vec![12, 11]),
        ("messages", "gte:2", vec![12, 11]),
        ("category", "Newsletters", vec![12]),
        ("tags", "client", vec![10]),
        ("date", "2026-12-05~2026-12-05", vec![11]),
        ("date", "2026-12-05~", vec![12, 11]),
        ("c_gone", "x", vec![12, 11, 10]),
    ] {
        assert_eq!(ids(&ctx, one(column, value), Value::Null), want, "{column}={value}");
    }
}

#[test]
fn sorts_searches_and_pages() {
    let ctx = applet();
    assert_eq!(ids(&ctx, json!([]), json!({ "columnId": "from", "direction": "asc" })), vec![10, 11, 12]);
    assert_eq!(ids(&ctx, json!([]), json!({ "columnId": "messages", "direction": "desc" })), vec![12, 11, 10]);
    let out = call(&ctx, "listTable", json!({ "mailboxId": 3, "search": "invoice" }));
    let row = &out["threads"][0];
    assert_eq!((out["total"].clone(), row["id"].clone()), (json!(1), json!(10)));
    assert_eq!(row["snippet"], "body ten");
    assert_eq!(row["tags"], json!([{ "id": 5, "name": "Client", "color": null }]));
    let page = call(&ctx, "listTable", json!({ "mailboxId": 3, "limit": 1, "offset": 1 }));
    assert_eq!((page["threads"][0]["id"].clone(), page["total"].clone()), (json!(11), json!(3)));
}

#[test]
fn custom_columns_hold_filter_and_sort_values() {
    let ctx = applet();
    let stage = call(&ctx, "saveTableColumn", json!({ "name": " Stage ", "type": "select", "options": ["Todo", "Done", "Done", ""] }));
    assert_eq!((stage["name"].clone(), stage["options"].clone()), (json!("Stage"), json!(["Todo", "Done"])));
    let amount = call(&ctx, "saveTableColumn", json!({ "name": "Amount", "type": "number" }));
    let paid = call(&ctx, "saveTableColumn", json!({ "name": "Paid", "type": "boolean" }));
    let (stage, amount, paid) = (stage["id"].as_str().unwrap(), amount["id"].as_str().unwrap(), paid["id"].as_str().unwrap());
    let set = |thread: i64, column: &str, value: Value| call(&ctx, "setTableValue", json!({ "threadId": thread, "columnId": column, "value": value }));
    set(10, stage, json!("Todo"));
    set(11, stage, json!("Done"));
    set(10, amount, json!(9));
    set(11, amount, json!("100"));
    set(11, paid, json!(true));

    assert_eq!(ids(&ctx, one(stage, "Todo|Done"), Value::Null), vec![11, 10]);
    assert_eq!(ids(&ctx, one(amount, "lt:10"), Value::Null), vec![10]);
    assert_eq!(ids(&ctx, one(paid, "Yes"), Value::Null), vec![11]);
    assert_eq!(ids(&ctx, one(paid, "No"), Value::Null), vec![12, 10]);
    // Numbers sort as numbers; rows without a value come last either way.
    assert_eq!(ids(&ctx, json!([]), json!({ "columnId": amount, "direction": "asc" })), vec![10, 11, 12]);
    assert_eq!(ids(&ctx, json!([]), json!({ "columnId": amount, "direction": "desc" })), vec![11, 10, 12]);

    let out = call(&ctx, "listTable", json!({ "mailboxId": 3 }));
    assert_eq!(out["threads"][1]["values"][stage], "Done");
    // Clearing removes it from the row; changing a type keeps the column.
    set(11, stage, Value::Null);
    assert_eq!(ids(&ctx, one(stage, "Done"), Value::Null), Vec::<i64>::new());
    let renamed = call(&ctx, "saveTableColumn", json!({ "id": stage, "name": "Phase" }));
    assert_eq!((renamed["type"].clone(), renamed["options"].clone()), (json!("select"), json!(["Todo", "Done"])));
    let bad = handler("setTableValue").unwrap()(&ctx, json!({ "threadId": 10, "columnId": amount, "value": "many" })).unwrap_err();
    assert_eq!(bad.code.as_deref(), Some(table::INVALID_VALUE));
    let ask = |id: &str| call(&ctx, "checkApproval", json!({ "method": "@rightplace/email.deleteTableColumn", "params": { "id": id }, "caller": { "kind": "agent" } }));
    let asked = ask(stage);
    assert_eq!((asked["title"].as_str(), asked["items"][0].as_str()), (Some("Delete the column \"Phase\" and its values"), Some("Values in it: 1. The mail stays.")));
    set(12, stage, json!("Todo"));
    assert_ne!(ask(stage)["state"], asked["state"]);
    assert_eq!(ask("c_none")["answer"], "refuse");
    call(&ctx, "deleteTableColumn", json!({ "id": stage }));
    assert_eq!(call(&ctx, "listTableColumns", json!({})).as_array().unwrap().len(), 2);
}

/// Two devices that hold different messages of one thread name it by different
/// messages, so its cell can have two rows after a sync.
#[test]
fn two_devices_keep_one_value_per_conversation() {
    let ctx = applet();
    let stage = call(&ctx, "saveTableColumn", json!({ "name": "Stage", "type": "select", "options": ["Todo", "Done"] }));
    let stage = stage["id"].as_str().unwrap();
    let set = |thread: i64, value: Value| call(&ctx, "setTableValue", json!({ "threadId": thread, "columnId": stage, "value": value }));
    let rows = || ctx.op("resourceDb.query", json!({ "sql": "SELECT conversation, value FROM cell_values ORDER BY conversation", "params": [] })).unwrap();
    let from_other_device = |value: Value| {
        let sql = "INSERT INTO cell_values VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at";
        let params = json!([format!("{stage}|me@example.com|m:<b2@x>"), stage, "me@example.com", "m:<b2@x>", value, 9_000_000_000_000_i64]);
        ctx.op("resourceDb.batch", json!({ "statements": [{ "sql": sql, "params": params }] })).unwrap();
    };
    let shown = || call(&ctx, "listTable", json!({ "mailboxId": 3 }))["threads"][1]["values"].clone();
    let by_stage = json!({ "columnId": stage, "direction": "asc" });

    // Emptying a cell that never had a value stores nothing to sync.
    set(12, Value::Null);
    assert_eq!(rows(), json!([]));

    set(11, json!("Todo"));
    from_other_device(json!("Done"));
    assert_eq!(shown(), json!({ stage: "Done" }));
    assert_eq!(ids(&ctx, one(stage, "Todo"), Value::Null), Vec::<i64>::new());
    assert_eq!(ids(&ctx, one(stage, "Done"), by_stage.clone()), vec![11]);

    // The other device emptied it.
    from_other_device(Value::Null);
    assert_eq!(shown(), json!({}));
    assert_eq!(ids(&ctx, one(stage, "Todo|Done"), Value::Null), Vec::<i64>::new());

    // A change here reaches both rows, so the older value never comes back.
    from_other_device(json!("Done"));
    set(11, json!("Todo"));
    assert_eq!(rows(), json!([{ "conversation": "m:<b1@x>", "value": "Todo" }, { "conversation": "m:<b2@x>", "value": "Todo" }]));
    set(11, Value::Null);
    assert_eq!(shown(), json!({}));
    assert_eq!(ids(&ctx, one(stage, "Todo|Done"), by_stage), Vec::<i64>::new());
}

/// A device that holds only newer mail of a thread still finds the value: its
/// replies name the messages it does not have.
#[test]
fn a_value_follows_the_conversation_to_a_device_without_its_first_message() {
    let ctx = applet();
    let mail = |sql: &str| ctx.op("mail.dbQuery", json!({ "sql": sql, "params": [] })).map(|_| ()).unwrap();
    let stage = call(&ctx, "saveTableColumn", json!({ "name": "Stage", "type": "select", "options": ["Todo", "Done"] }));
    let stage = stage["id"].as_str().unwrap();
    let rows = || ctx.op("resourceDb.query", json!({ "sql": "SELECT conversation, value FROM cell_values ORDER BY conversation", "params": [] })).unwrap();
    let shown = || call(&ctx, "listTable", json!({ "mailboxId": 3 }))["threads"][1]["values"].clone();
    let by_stage = json!({ "columnId": stage, "direction": "asc" });

    // The other device has the first message and stored its value under it.
    ctx.op("resourceDb.batch", json!({ "statements": [{ "sql": "INSERT INTO cell_values VALUES (?, ?, ?, ?, ?, ?)",
        "params": [format!("{stage}|me@example.com|m:<root@x>"), stage, "me@example.com", "m:<root@x>", "Todo", 5] }] })).unwrap();
    assert_eq!(shown(), json!({}));

    // Named by the whole chain, by its first entry, and by In-Reply-To alone.
    for headers in ["\"references\" = '<root@x> <mid@x>', in_reply_to = '<mid@x>'", "\"references\" = '<root@x>', in_reply_to = NULL", "\"references\" = NULL, in_reply_to = '<root@x>'"] {
        mail(&format!("UPDATE message SET {headers} WHERE id = 110"));
        assert_eq!(shown(), json!({ stage: "Todo" }), "{headers}");
        assert_eq!(ids(&ctx, one(stage, "Todo"), by_stage.clone()), vec![11], "{headers}");
    }

    // A change here goes to the same row, and a new value starts under the first message.
    call(&ctx, "setTableValue", json!({ "threadId": 11, "columnId": stage, "value": "Done" }));
    assert_eq!(rows(), json!([{ "conversation": "m:<root@x>", "value": "Done" }]));
    ctx.op("resourceDb.batch", json!({ "statements": [{ "sql": "DELETE FROM cell_values", "params": [] }] })).unwrap();
    call(&ctx, "setTableValue", json!({ "threadId": 11, "columnId": stage, "value": "Todo" }));
    assert_eq!(rows(), json!([{ "conversation": "m:<root@x>", "value": "Todo" }]));

    // Without the first message two replies can be two threads here: both are that conversation.
    mail("UPDATE message SET \"references\" = '<root@x>' WHERE id = 120");
    mail("UPDATE thread SET gmail_thread_id = NULL WHERE id = 12");
    assert_eq!(ids(&ctx, one(stage, "Todo"), Value::Null), vec![12, 11]);
    let all = call(&ctx, "listTable", json!({ "mailboxId": 3 }));
    assert_eq!(all["threads"][0]["values"], json!({ stage: "Todo" }));
}

#[test]
fn columns_need_an_applet() {
    applet();
    let ctx = Ctx { applet_id: APPLET_ID.to_owned(), resource_id: None };
    assert_eq!(call(&ctx, "listTableColumns", json!({})), json!([]));
    let err = handler("saveTableColumn").unwrap()(&ctx, json!({ "name": "X" })).unwrap_err();
    assert_eq!(err.code.as_deref(), Some(table::NEEDS_APPLET));
}

#[test]
fn a_sender_shows_its_names_counts_and_conversations() {
    let ctx = applet();
    let out = call(&ctx, "getSender", json!({ "mailboxId": 3, "address": "billing@acme.com" }));
    assert_eq!((out["names"].clone(), out["received"].clone(), out["sent"].clone()), (json!(["Acme Billing"]), json!(1), json!(0)));
    assert_eq!(out["recent"], json!([{ "threadId": 10, "date": "2026-12-01T10:00:00+00:00", "subject": "Invoice 100%", "hasUnread": true }]));
    let team = call(&ctx, "getSender", json!({ "mailboxId": 3, "address": "team@example.com" }));
    assert_eq!((team["received"].clone(), team["sent"].clone(), team["lastDate"].clone()), (json!(0), json!(1), Value::Null));
}

fn refused(ctx: &Ctx, verb: &str, params: Value) {
    let err = handler(verb).unwrap()(ctx, params.clone()).expect_err(&format!("{verb} {params}"));
    assert_eq!(err.code.as_deref(), Some(scope::NOT_IN_ACCOUNT), "{verb} {params}: {}", err.message);
}

#[test]
fn an_applet_reaches_only_its_own_accounts() {
    let ctx = applet();
    refused(&ctx, "get", json!({ "messageId": 900 }));
    refused(&ctx, "listMessages", json!({ "mailboxId": 90 }));
    refused(&ctx, "search", json!({ "accountId": 9, "query": "x" }));
    refused(&ctx, "connProfiles", json!({ "accountId": 9 }));
    refused(&ctx, "connectGoogle", json!({ "accountId": 9 }));
    refused(&ctx, "send", json!({ "input": { "to": ["a@b.c"], "subject": "s", "inReplyTo": 900 } }));
    refused(&ctx, "send", json!({ "input": { "to": ["a@b.c"], "subject": "s", "attachmentIds": [1, 3] } }));
    refused(&ctx, "saveAttachment", json!({ "attachmentId": 2 }));
    refused(&ctx, "removeDraftAttachment", json!({ "attachmentId": 3 }));
    call(&ctx, "saveAttachment", json!({ "attachmentId": 1 }));
    call(&ctx, "removeDraftAttachment", json!({ "attachmentId": 1 }));
    // 0 means the caller does not know the mailbox.
    call(&ctx, "fetchBody", json!({ "messageId": 100, "mailboxId": 0, "uid": 0 }));
}

#[test]
fn every_method_that_touches_mail_is_declared_for_an_applet() {
    let manifest: Value = serde_json::from_str(include_str!("../../applet.json")).unwrap();
    let global: Vec<&str> = manifest["methods"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|m| m["scope"] == "global")
        .map(|m| m["name"].as_str().unwrap().trim_start_matches("@rightplace/email."))
        .collect();
    assert_eq!(global, [
        "health", "openCompose", "listDeviceAccounts", "listViews", "testConnectionRaw", "startServices", "setViewActive", "setSyncPaused",
        "listSignatures", "accountSignatures", "createSignature", "updateSignature", "deleteSignature", "assignSignature", "saveView", "deleteView",
    ]);
}

#[test]
fn an_id_names_the_account_of_an_applet_with_several() {
    let ctx = applet_of(json!(["me@example.com", "work@example.org"]));
    let found = call(&ctx, "search", json!({ "mailboxId": 3, "query": "nothing" }));
    assert_eq!(found, json!([]));
    // Named by nothing, the search covers every account of the Applet.
    let found = call(&ctx, "search", json!({ "query": "lunch" }));
    assert_eq!(found[0]["id"], json!(110));
    refused(&ctx, "search", json!({ "mailboxId": 90, "query": "x" }));
}

#[test]
fn an_applet_without_an_account_lists_none() {
    assert_eq!(call(&applet_of(json!([])), "listAccounts", json!({})), json!([]));
}

/// A date no mail can have does not put it first: it stands where it arrived.
#[test]
fn an_impossible_date_is_listed_where_the_mail_arrived() {
    let ctx = applet_with(json!(["me@example.com"]), "
        INSERT INTO message (id, account_id, thread_id, date) VALUES (112, 1, 13, '2611-09-23T18:22:10+00:00'), (115, 1, 14, 'Thu, 28 Mar 2024 9:49:43 +0100'), (90, 1, 15, '24 Oct 20 03:39:47'), (91, 1, 16, NULL);
        INSERT INTO message_mailbox (message_id, mailbox_id, uid) VALUES (112, 3, 112), (115, 3, 115), (90, 3, 90), (91, 3, 91);
        INSERT INTO thread_mailbox (thread_id, mailbox_id, msg_count, latest_date) VALUES (13, 3, 1, '2611-09-23T18:22:10+00:00'), (14, 3, 1, 'Thu, 28 Mar 2024 9:49:43 +0100'), (15, 3, 1, '24 Oct 20 03:39:47'), (16, 3, 1, NULL);");
    let id = |v: &Value| v["id"].as_i64().unwrap();
    let all: Vec<i64> = call(&ctx, "listMessages", json!({})).as_array().unwrap().iter().map(id).collect();
    assert_eq!(all, [120, 115, 112, 111, 110, 100, 91, 90]);
    let paged: Vec<i64> = (0..8).flat_map(|n| call(&ctx, "listMessages", json!({ "mailbox": "INBOX", "limit": 1, "offset": n })).as_array().unwrap().iter().map(id).collect::<Vec<_>>()).collect();
    assert_eq!(paged, all);

    let threads = [12, 14, 13, 11, 10, 16, 15];
    let (mut seen, mut cursor) = (Vec::new(), Value::Null);
    loop {
        let mut params = json!({ "limit": 1 });
        if !cursor.is_null() {
            params["cursor"] = cursor;
        }
        let page = call(&ctx, "list", params);
        seen.extend(page["threads"].as_array().unwrap().iter().map(id));
        cursor = page["nextCursor"].clone();
        if cursor.is_null() {
            break;
        }
    }
    assert_eq!(seen, threads);
    assert_eq!(ids(&ctx, json!([]), Value::Null), threads);
}

#[test]
fn a_mailbox_is_named_by_role_or_is_the_inbox() {
    let ctx = applet();
    assert_eq!(call(&ctx, "listTable", json!({}))["total"], json!(3));
    let err = handler("listMessages").unwrap()(&ctx, json!({ "mailbox": "spam" })).unwrap_err();
    assert_eq!(err.code.as_deref(), Some(scope::MAILBOX_NOT_FOUND));
    assert!(err.message.contains("inbox"), "{}", err.message);
    // With several accounts a mailbox still tells the account; none is refused.
    let two = applet_of(json!(["me@example.com", "work@example.org"]));
    assert_eq!(call(&two, "listTable", json!({ "mailboxId": 3 }))["total"], json!(3));
    refused(&two, "listTable", json!({ "mailboxId": 90 }));
    let err = handler("list").unwrap()(&two, json!({})).unwrap_err();
    assert_eq!(err.code.as_deref(), Some(scope::ACCOUNT_REQUIRED));
}
