//! TS-vs-Rust parity. `parity.json` was recorded by running the TypeScript
//! handlers (`../src/index.node.ts` `registerMethods`) over the real
//! `host-ctx.ts` with a fake transport that records every host call
//! (`host.tauriInvoke` recorded as `core.invoke`) and replays scripted
//! replies. Each case is replayed here: the host requests must match in
//! order, and so must the result or the error message.

use super::*;
use rp_applet_guest::testing::set_op_handler;
use std::cell::RefCell;
use std::rc::Rc;

fn ctx() -> Ctx {
    Ctx { applet_id: APPLET_ID.to_owned(), resource_id: None }
}

/// The two listings are the recorded ones except for their order (arrived.rs).
fn ordered_by_arrival(mut call: Value) -> Value {
    let recorded = sql_of(&call);
    let now = if recorded == SQL_LIST_MESSAGES_BY_MAILBOX {
        arrived::sql_list_messages()
    } else if recorded == SQL_THREADS_KEYSET_PLAIN {
        db::sql_list_threads_keyset(false, false)
    } else if recorded == SQL_THREADS_KEYSET_CATEGORY {
        db::sql_list_threads_keyset(true, false)
    } else if recorded == SQL_THREADS_KEYSET_CURSOR {
        db::sql_list_threads_keyset(false, true)
    } else if recorded == SQL_THREADS_KEYSET_CATEGORY_CURSOR {
        db::sql_list_threads_keyset(true, true)
    } else {
        return call;
    };
    call["params"]["sql"] = json!(now);
    call
}

#[test]
fn replays_every_recorded_typescript_case() {
    let cases: Vec<Value> = serde_json::from_str(include_str!("../parity.json")).unwrap();
    assert!(cases.len() >= 90);
    for case in cases {
        let name = case["name"].as_str().unwrap().to_owned();
        let verb = case["verb"].as_str().unwrap();
        let replies: Vec<Value> = case["replies"].as_array().unwrap().clone();
        let seen: Rc<RefCell<Vec<Value>>> = Rc::default();
        let queue = Rc::new(RefCell::new(replies.into_iter()));
        let (seen_in, queue_in) = (seen.clone(), queue.clone());
        set_op_handler(move |op, params| {
            seen_in.borrow_mut().push(json!({ "op": op, "params": params }));
            match queue_in.borrow_mut().next() {
                Some(reply) if reply.get("err").is_some() => Err(("failed".into(), reply["err"].as_str().unwrap().into())),
                Some(reply) => Ok(reply["ok"].clone()),
                None => Ok(Value::Null),
            }
        });
        let outcome = handler(verb).unwrap_or_else(|| panic!("{name}: no handler"))(&ctx(), case["params"].clone());
        let expected: Vec<Value> = case["calls"].as_array().unwrap().iter().cloned().map(ordered_by_arrival).collect();
        assert_eq!(*seen.borrow(), expected, "{name}: host requests");
        match (&case["error"], outcome) {
            (Value::Null, Ok(result)) => {
                assert_eq!(result, case["result"], "{name}: result");
                // Key order too (cursor payloads and results are serialized).
                assert_eq!(serde_json::to_string(&result).unwrap(), serde_json::to_string(&case["result"]).unwrap(), "{name}: result order");
            }
            (Value::String(message), Err(err)) => assert_eq!(&err.message, message, "{name}: error"),
            (expected, got) => panic!("{name}: expected {expected:?}, got {got:?}"),
        }
    }
}

#[test]
fn every_declared_method_is_exported() {
    let manifest: Value = serde_json::from_str(include_str!("../../applet.json")).unwrap();
    let mut declared: Vec<String> = manifest["methods"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| m["name"].as_str().unwrap().trim_start_matches("@rightplace/email.").to_owned())
        .collect();
    let mut exported: Vec<String> = RP_METHOD_VERBS.iter().map(|v| (*v).to_owned()).chain(["move".to_owned()]).collect();
    declared.sort();
    exported.sort();
    assert_eq!(declared, exported);
}

#[test]
fn no_method_uses_the_command_bridge() {
    let manifest: Value = serde_json::from_str(include_str!("../../applet.json")).unwrap();
    assert_eq!(manifest["portable"]["commands"], json!([]), "Email is a developer-key Applet: no portable.commands");
    let cases: Vec<Value> = serde_json::from_str(include_str!("../parity.json")).unwrap();
    for case in &cases {
        for call in case["calls"].as_array().unwrap() {
            assert_ne!(call["op"], "core.invoke", "{}", case["name"]);
        }
    }
}

#[test]
fn health_matches_the_documented_shape() {
    let out = health(&ctx(), json!({})).unwrap();
    assert_eq!(out["ok"], true);
    assert_eq!(out["appletId"], APPLET_ID);
    assert_eq!(out["pid"], 0);
    assert_eq!(out["nodeVersion"], "unknown");
    assert!(out["serverTs"].is_i64());
    assert_eq!(health(&Ctx::default(), json!({})).unwrap()["appletId"], APPLET_ID);
}

#[test]
fn a_cursor_from_list_reads_back() {
    set_op_handler(|_, _| Ok(json!({ "rows": [
        { "thread_id": 9, "mailbox_id": 3, "latest_date": "2026-05-01" },
        { "thread_id": 8, "mailbox_id": 3, "latest_date": "2026-04-01" }
    ] })));
    let page = list(&ctx(), json!({ "mailboxId": 3, "limit": 1 })).unwrap();
    let cursor = page["nextCursor"].as_str().unwrap().to_owned();
    assert_eq!(decode_thread_cursor(&cursor).unwrap(), json!({ "version": 1, "mailboxId": 3, "category": null, "latestDate": "2026-05-01", "threadId": 9 }));
    let seen: Rc<RefCell<Vec<Value>>> = Rc::default();
    let seen_in = seen.clone();
    set_op_handler(move |_, params| {
        seen_in.borrow_mut().push(params["params"].clone());
        Ok(json!({ "rows": [] }))
    });
    list(&ctx(), json!({ "mailboxId": 3, "limit": 1, "cursor": cursor })).unwrap();
    assert_eq!(seen.borrow()[0], json!([3, "2026-05-01", "2026-05-01", 9, 2]));
}

// ── Accounts of an Email Applet (scope.rs) ────────────────────────────────

/// Run `verb` for an Email Resource, answering host ops from `reply`; returns
/// the outcome and every op seen.
pub(crate) fn run_bound(verb: &str, params: Value, reply: impl Fn(&str, &Value) -> Result<Value, (String, String)> + 'static) -> (Result<Value, MethodError>, Vec<Value>) {
    let seen: Rc<RefCell<Vec<Value>>> = Rc::default();
    let seen_in = seen.clone();
    set_op_handler(move |op, params| {
        seen_in.borrow_mut().push(json!({ "op": op, "params": params }));
        reply(op, params)
    });
    let ctx = Ctx { applet_id: APPLET_ID.to_owned(), resource_id: Some("res-1".into()) };
    let out = handler(verb).unwrap()(&ctx, params);
    let calls = seen.borrow().clone();
    (out, calls)
}

pub(crate) fn sql_of(call: &Value) -> String {
    call["params"]["sql"].as_str().unwrap_or_default().to_owned()
}

fn is_account_lookup(params: &Value) -> bool {
    params["sql"].as_str().unwrap_or("").contains("FROM account WHERE lower(email) IN")
}

#[test]
fn a_bound_call_with_one_account_fills_it_in() {
    let (out, calls) = run_bound("listMailboxes", json!({}), |op, params| match op {
        "resource.getConfig" => Ok(json!({ "emailAddresses": ["me@example.com"] })),
        "mail.dbQuery" if is_account_lookup(params) => Ok(json!({ "rows": [{ "id": 7 }] })),
        _ => Ok(json!({ "rows": [] })),
    });
    assert_eq!(out.unwrap(), json!([]));
    let last = calls.last().unwrap();
    assert_eq!(sql_of(last), SQL_LIST_MAILBOXES);
    assert_eq!(last["params"]["params"], json!([7]));
}

#[test]
fn a_bound_call_takes_the_named_account_of_the_applet() {
    let (out, calls) = run_bound("listMailboxes", json!({ "accountId": 8 }), |op, params| match op {
        "resource.getConfig" => Ok(json!({ "emailAddresses": ["me@example.com", "work@example.com"] })),
        "mail.dbQuery" if is_account_lookup(params) => Ok(json!({ "rows": [{ "id": 7 }, { "id": 8 }] })),
        _ => Ok(json!({ "rows": [] })),
    });
    assert_eq!(out.unwrap(), json!([]));
    assert_eq!(calls.last().unwrap()["params"]["params"], json!([8]));
}

#[test]
fn a_bound_call_refuses_an_account_of_another_applet() {
    let (out, _) = run_bound("listMailboxes", json!({ "accountId": 99 }), |op, params| match op {
        "resource.getConfig" => Ok(json!({ "emailAddresses": ["me@example.com"] })),
        "mail.dbQuery" if is_account_lookup(params) => Ok(json!({ "rows": [{ "id": 7 }] })),
        _ => Ok(json!({ "rows": [] })),
    });
    assert_eq!(out.unwrap_err().code.as_deref(), Some(scope::NOT_IN_ACCOUNT));
}

#[test]
fn a_bound_call_with_several_accounts_must_name_one() {
    let (out, _) = run_bound("listMailboxes", json!({}), |op, params| match op {
        "resource.getConfig" => Ok(json!({ "emailAddresses": ["me@example.com", "work@example.com"] })),
        "mail.dbQuery" if is_account_lookup(params) => Ok(json!({ "rows": [{ "id": 7 }, { "id": 8 }] })),
        "mail.dbQuery" => Ok(json!({ "rows": [{ "id": 7, "email": "me@example.com" }, { "id": 8, "email": "work@example.com" }] })),
        _ => Ok(json!({ "rows": [] })),
    });
    let err = out.unwrap_err();
    assert_eq!(err.code.as_deref(), Some(scope::ACCOUNT_REQUIRED));
    assert!(err.message.contains("7 (me@example.com), 8 (work@example.com)"), "{}", err.message);
}

#[test]
fn a_bound_call_without_a_local_account_is_not_connected() {
    let (out, _) = run_bound("listMailboxes", json!({}), |op, _| match op {
        "resource.getConfig" => Ok(json!({ "emailAddresses": ["me@example.com"] })),
        _ => Ok(json!({ "rows": [] })),
    });
    assert_eq!(out.unwrap_err().code.as_deref(), Some(scope::NOT_CONNECTED));

    let (out, _) = run_bound("listMailboxes", json!({}), |op, _| match op {
        "resource.getConfig" => Ok(json!({})),
        _ => Ok(json!({ "rows": [] })),
    });
    assert_eq!(out.unwrap_err().code.as_deref(), Some(scope::NOT_CONNECTED));
}

#[test]
fn an_applet_without_accounts_can_connect_one() {
    let (out, calls) = run_bound("addAccount", json!({ "email": "new@example.com" }), |op, _| match op {
        "resource.getConfig" => Ok(json!({})),
        _ => Ok(json!({ "id": 3 })),
    });
    assert!(out.is_ok());
    assert_eq!(calls.last().unwrap()["op"], "mail.addAccount");
}

#[test]
fn remove_account_takes_an_own_or_unlisted_account_only() {
    let reply = |listed: bool| move |op: &str, params: &Value| match op {
        "resource.getConfig" => Ok(json!({ "emailAddresses": ["me@example.com"] })),
        "mail.dbQuery" if is_account_lookup(params) => Ok(json!({ "rows": [{ "id": 7 }] })),
        "mail.dbQuery" => Ok(json!({ "rows": [{ "email": "other@example.com" }] })),
        "resources.listByType" => Ok(json!([{ "id": "res-2" }])),
        "resources.get" => Ok(json!({ "configJson": if listed { r#"{"emailAddresses":["other@example.com"]}"# } else { "{}" } })),
        _ => Ok(json!(null)),
    };
    let (out, _) = run_bound("removeAccount", json!({ "accountId": 7 }), reply(true));
    assert!(out.is_ok());
    let (out, _) = run_bound("removeAccount", json!({ "accountId": 9 }), reply(false));
    assert!(out.is_ok());
    let (out, _) = run_bound("removeAccount", json!({ "accountId": 9 }), reply(true));
    assert_eq!(out.unwrap_err().code.as_deref(), Some(scope::NOT_IN_ACCOUNT));
}

#[test]
fn a_bound_call_refuses_ids_of_another_account() {
    let (out, calls) = run_bound("list", json!({ "mailboxId": 3 }), |op, params| match op {
        "resource.getConfig" => Ok(json!({ "emailAddresses": ["me@example.com"] })),
        "mail.dbQuery" if is_account_lookup(params) => Ok(json!({ "rows": [{ "id": 7 }] })),
        "mail.dbQuery" if params["sql"].as_str().unwrap_or("").contains("COUNT(*) AS n FROM mailbox") => {
            Ok(json!({ "rows": [{ "n": 0 }] }))
        }
        _ => Ok(json!({ "rows": [] })),
    });
    assert_eq!(out.unwrap_err().code.as_deref(), Some(scope::NOT_IN_ACCOUNT));
    let check = calls.last().unwrap();
    assert_eq!(check["params"]["params"], json!([7, 3]));
}

#[test]
fn an_unbound_call_must_name_its_account() {
    set_op_handler(|_, _| Ok(json!({ "rows": [] })));
    let err = handler("listMailboxes").unwrap()(&ctx(), json!({})).unwrap_err();
    assert_eq!(err.code.as_deref(), Some(scope::ACCOUNT_REQUIRED));
    // getOverview keeps "every account" without a Resource.
    assert!(handler("getOverview").unwrap()(&ctx(), json!({})).is_ok());
}

#[test]
fn page_forwarders_drop_the_selection() {
    let forwarded = super::without_identity(serde_json::json!({
        "active": true, "resourceId": "r-1", "appletId": "@rightplace/email", "manifestId": "@rightplace/email"
    }));
    assert_eq!(forwarded, serde_json::json!({ "active": true }));
    assert_eq!(super::without_identity(serde_json::Value::Null), serde_json::Value::Null);
}

#[test]
fn search_terms_are_literal_fts_words() {
    assert_eq!(literal_fts_query("e-mail").as_deref(), Some("\"e-mail\""));
    assert_eq!(literal_fts_query("  wizz*  air ").as_deref(), Some("\"wizz*\" AND \"air\""));
    assert_eq!(literal_fts_query("say \"hi\"").as_deref(), Some("\"say\" AND \"\"\"hi\"\"\""));
    assert_eq!(literal_fts_query("   "), None);
}

#[test]
fn a_blank_search_returns_nothing_without_a_query() {
    let (out, calls) = run_bound("search", json!({ "accountId": 7, "query": "  " }), |op, params| match op {
        "resource.getConfig" => Ok(json!({ "emailAddresses": ["me@example.com"] })),
        "mail.dbQuery" if is_account_lookup(params) => Ok(json!({ "rows": [{ "id": 7 }] })),
        _ => Ok(json!({ "rows": [] })),
    });
    assert_eq!(out.unwrap(), json!([]));
    assert!(calls.iter().all(|c| !sql_of(c).contains("message_fts")));
}

fn two_account_reply(op: &str, params: &Value) -> Result<Value, (String, String)> {
    match op {
        "resource.getConfig" => Ok(json!({ "emailAddresses": ["a@example.com", "b@example.com"] })),
        "mail.dbQuery" if is_account_lookup(params) => Ok(json!({ "rows": [{ "id": 7 }, { "id": 8 }] })),
        // Ownership counts: every named id belongs.
        "mail.dbQuery" => Ok(json!({ "rows": [{ "n": 1 }] })),
        _ => Ok(json!([])),
    }
}

#[test]
fn advanced_search_fills_the_account_and_makes_text_literal() {
    let (out, calls) = run_bound(
        "searchAdvanced",
        json!({ "filter": { "textQuery": "e-mail  report", "from": "acme", "isUnread": true } }),
        |op, params| match op {
            "resource.getConfig" => Ok(json!({ "emailAddresses": ["me@example.com"] })),
            "mail.dbQuery" if is_account_lookup(params) => Ok(json!({ "rows": [{ "id": 7 }] })),
            _ => Ok(json!([])),
        },
    );
    assert_eq!(out.unwrap(), json!([]));
    let last = calls.last().unwrap();
    assert_eq!(last["op"], "mail.searchAdvanced");
    assert_eq!(last["params"]["filter"]["accountId"], json!(7));
    assert_eq!(last["params"]["filter"]["textQuery"], json!("\"e-mail\" AND \"report\""));
    assert_eq!(last["params"]["filter"]["from"], json!("acme"));
}

#[test]
fn advanced_search_drops_a_blank_text_query() {
    let (_, calls) = run_bound("searchAdvanced", json!({ "filter": { "accountId": 8, "textQuery": "  ", "isStarred": true } }), two_account_reply);
    let last = calls.last().unwrap();
    assert_eq!(last["params"]["filter"]["accountId"], json!(8));
    assert!(last["params"]["filter"].get("textQuery").is_none());
}

#[test]
fn advanced_search_refuses_another_account_and_covers_all_when_none_is_named() {
    let (out, calls) = run_bound("searchAdvanced", json!({ "filter": { "accountId": 99, "from": "x" } }), two_account_reply);
    assert_eq!(out.unwrap_err().code.as_deref(), Some(scope::NOT_IN_ACCOUNT));
    assert!(calls.iter().all(|c| c["op"] != "mail.searchAdvanced"));
    let row = |id: i64, date: &str| json!({ "id": id, "date": date });
    let (out, _) = run_bound("searchAdvanced", json!({ "filter": { "from": "x", "limit": 3 } }), move |op, params| match op {
        "mail.searchAdvanced" => Ok(match params["filter"]["accountId"].as_i64() {
            Some(7) => json!([row(1, "2026-12-03"), row(2, "2026-12-01")]),
            Some(8) => json!([row(3, "2026-12-04"), row(4, "2026-12-02")]),
            other => panic!("{other:?}"),
        }),
        _ => two_account_reply(op, params),
    });
    assert_eq!(out.unwrap().as_array().unwrap().iter().map(|m| m["id"].clone()).collect::<Vec<_>>(), [json!(3), json!(1), json!(4)]);
}

#[test]
fn archive_forwards_the_selection() {
    let (out, calls) = run_bound("archiveMessages", json!({ "messageIds": [5], "mailboxId": 3, "resourceId": "res-1" }), |op, params| match op {
        "resource.getConfig" => Ok(json!({ "emailAddresses": ["me@example.com"] })),
        "mail.dbQuery" if is_account_lookup(params) => Ok(json!({ "rows": [{ "id": 7 }] })),
        "mail.dbQuery" => Ok(json!({ "rows": [{ "n": 1 }] })),
        _ => Ok(Value::Null),
    });
    assert_eq!(out.unwrap(), Value::Null);
    let last = calls.last().unwrap();
    assert_eq!(last["op"], "mail.archiveMessages");
    assert_eq!(last["params"], json!({ "messageIds": [5], "mailboxId": 3 }));
}
