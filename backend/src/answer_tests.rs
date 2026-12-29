//! `answerSearch`: RightPlace's search asks one Email Applet for its mail.

use super::*;
use crate::tests::run_bound;

/// The Email Applet `res-1` lists two addresses (accounts 1 and 2).
fn run(request: Value, fail_account: Option<i64>) -> (R, Vec<Value>) {
    run_bound("answerSearch", json!({ "operation": "search", "providerRole": "search", "params": request }), move |op, params| {
        let sql = params["sql"].as_str().unwrap_or("");
        match op {
            "resource.getConfig" => Ok(json!({ "emailAddresses": ["A@example.com", "b@example.com"] })),
            "mail.dbQuery" if sql.contains("FROM account WHERE lower(email) IN") => {
                assert_eq!(params["params"], json!(["a@example.com", "b@example.com"]));
                Ok(json!({ "rows": [{ "id": 1 }, { "id": 2 }] }))
            }
            "mail.dbQuery" if sql == SQL_SEARCH_NO_MAILBOX => {
                let account = params["params"][1].as_i64().unwrap();
                if fail_account == Some(account) {
                    return Err(("failed".into(), "disk I/O error".into()));
                }
                let row = |id: i64, date: &str, subject: Value, from_name: Value| json!({ "id": id, "account_id": account, "thread_id": id * 10,
                    "subject": subject, "from_name": from_name, "from_address": "ada@example.com", "date": date, "snippet": "the invoice is attached" });
                Ok(json!({ "rows": match account {
                    1 => vec![row(10, "2026-03-01T00:00:00Z", json!("Invoice 10"), json!("Ada")), row(11, "2026-06-01T00:00:00Z", Value::Null, json!("Ada"))],
                    _ => vec![row(20, "2026-05-01T00:00:00Z", json!("Invoice 20"), Value::Null)],
                } }))
            }
            // The inbox comes first for mail 11; no mailbox holds mail 20 any more.
            "mail.dbQuery" if sql.contains("FROM message_mailbox mm JOIN mailbox b") => {
                assert_eq!(params["params"], json!([11, 20, 10]));
                Ok(json!({ "rows": [{ "message_id": 11, "mailbox_id": 5 }, { "message_id": 11, "mailbox_id": 8 }, { "message_id": 10, "mailbox_id": 8 }] }))
            }
            other => panic!("unexpected op {other}: {params}"),
        }
    })
}

fn sql_of(call: &Value) -> String {
    call["params"]["sql"].as_str().unwrap_or_default().to_owned()
}

#[test]
fn the_applets_accounts_are_searched_as_search_does_and_a_row_leads_to_the_applet() {
    let (out, calls) = run(json!({ "query": "  invoice-2 ", "surface": "rpterm", "excludedCategories": [] }), None);
    let groups = out.unwrap();
    assert_eq!(groups.as_array().unwrap().len(), 1);
    assert_eq!(groups[0]["category"], "email");
    assert_eq!(groups[0]["label"], "Email Messages");
    assert_eq!(groups[0]["totalInCategory"], 3);
    // Newest first between the accounts; every row names the calling Applet.
    let hits = groups[0]["hits"].as_array().unwrap();
    let routes: Vec<&str> = hits.iter().map(|h| h["route"].as_str().unwrap()).collect();
    assert_eq!(routes, ["/tab/resource/res-1?mail=11&account=1&mailbox=5", "/tab/resource/res-1?mail=20", "/tab/resource/res-1?mail=10&account=1&mailbox=8"]);
    assert_eq!(hits[0]["title"], "(no subject)");
    assert_eq!(hits[1], json!({
        "id": "mail:20", "title": "Invoice 20", "subtitle": "ada@example.com · 2026-05-01", "category": "email",
        "route": "/tab/resource/res-1?mail=20", "matchSnippet": "the invoice is attached", "icon": null, "score": 1.0,
        "projectId": null, "projectName": null, "resourceId": "res-1", "resourceType": "email"
    }));
    // The same statement and literal query as `search`, ten rows an account.
    let asked: Vec<Value> = calls.iter().filter(|c| sql_of(c) == SQL_SEARCH_NO_MAILBOX).map(|c| c["params"]["params"].clone()).collect();
    assert_eq!(asked, [json!(["\"invoice-2\"", 1, 10]), json!(["\"invoice-2\"", 2, 10])]);
}

#[test]
fn nothing_is_read_for_an_empty_text_a_regular_expression_or_an_excluded_group() {
    for request in [
        json!({ "query": "   " }),
        json!({ "query": "inv.*", "useRegex": true }),
        json!({ "query": "invoice", "excludedCategories": ["file", "email"] }),
    ] {
        let (out, calls) = run(request, None);
        assert_eq!(out.unwrap(), json!([]));
        assert!(calls.is_empty());
    }
}

#[test]
fn an_account_that_cannot_be_searched_fails_the_answer() {
    let (out, _) = run(json!({ "query": "invoice" }), Some(2));
    assert!(out.unwrap_err().message.contains("disk I/O error"));
}

#[test]
fn a_call_without_an_email_applet_reads_nothing() {
    use rp_applet_guest::testing::set_op_handler;
    set_op_handler(|op, _| panic!("unexpected op {op}"));
    let ctx = Ctx { applet_id: APPLET_ID.to_owned(), resource_id: None };
    let input = json!({ "operation": "search", "params": { "query": "invoice" } });
    assert_eq!(handler("answerSearch").unwrap()(&ctx, input).unwrap(), json!([]));
}
