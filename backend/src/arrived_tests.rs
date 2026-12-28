//! `findNewMail` over scripted server searches.

use super::*;
use crate::tests::run_bound;

const CLOCK: &str = "2026-12-27T10:00:00";

fn mail(id: i64, from: &str, subject: &str, date: &str) -> Value {
    json!({ "id": id, "threadId": id, "subject": subject, "fromName": null, "fromAddress": from, "toAddresses": "[\"me@example.com\"]",
        "date": date, "createdAt": "2026-12-28 09:00:00", "snippet": "", "hasAttachments": false, "bodyFetched": false })
}

/// Accounts 7 (Gmail) and 8 (another server); `search` answers the server.
fn reply(search: impl Fn(&Value) -> Result<Value, (String, String)> + 'static) -> impl Fn(&str, &Value) -> Result<Value, (String, String)> + 'static {
    move |op, p| {
        let sql = p["sql"].as_str().unwrap_or("");
        match op {
            "resource.getConfig" => Ok(json!({ "emailAddresses": ["me@example.com", "work@example.org"] })),
            "mail.dbQuery" if sql.contains("AS since_epoch") => Ok(json!({ "rows": [{ "since_epoch": "1798365600", "since": CLOCK, "future": "2026-12-30T10:00:00" }] })),
            "mail.dbQuery" if sql.contains("provider FROM account WHERE id IN") => {
                let all = [json!({ "id": 7, "email": "me@example.com", "provider": "gmail" }), json!({ "id": 8, "email": "work@example.org", "provider": "imap" })];
                let asked = p["params"].as_array().unwrap().clone();
                Ok(json!({ "rows": all.into_iter().filter(|a| asked.contains(&a["id"])).collect::<Vec<_>>() }))
            }
            "mail.dbQuery" if sql.contains("FROM account") => Ok(json!({ "rows": [{ "id": 7 }, { "id": 8 }] })),
            "mail.dbQuery" if sql.contains("FROM mailbox") => Ok(json!({ "rows": [{ "id": p["params"][0].as_i64().unwrap() * 10, "role": "inbox" }, { "id": p["params"][0].as_i64().unwrap() * 10 + 1, "role": "spam" }] })),
            "mail.dbQuery" if sql.contains("FROM message_body") => Ok(json!({ "rows": [{ "message_id": 1, "body_text": " ", "body_html":
                "<html><head><title>T</title><style>p{color:red}</style></head><body><p>Your code&nbsp;is</p><b>12</b><span>34</span><!-- <x> --><br>Bye &amp; thanks &#x2713;</body></html>" }] })),
            "mail.serverSearch" => search(p),
            "mail.fetchBody" => Ok(json!({})),
            other => panic!("unexpected {other}: {sql}"),
        }
    }
}

#[test]
fn one_call_searches_every_account_and_reads_the_newest() {
    let (out, calls) = run_bound("findNewMail", json!({ "from": "run pod" }), reply(|p| Ok(match p["mailboxId"].as_i64() {
        Some(70) => json!([mail(1, "no-reply@runpod.io", "Code", "2026-12-28T08:00:00+00:00")]),
        Some(80) => json!([mail(2, "x@run pod.io", "Hi", "2026-12-28T07:00:00+00:00"), mail(3, "a@run pod.io", "Old", "2026-12-20T07:00:00+00:00"), mail(4, "other@b.c", "names run pod", "2026-12-28T07:30:00+00:00")]),
        _ => json!([mail(5, "spam@run pod.io", "In spam", "2611-01-01T00:00:00+00:00")]),
    })));
    let out = out.unwrap();
    let ids: Vec<i64> = out["messages"].as_array().unwrap().iter().map(|m| m["id"].as_i64().unwrap()).collect();
    // 5 has an impossible date: it counts from when this device first saw it.
    assert_eq!(ids, [5, 1, 2]);
    assert_eq!(out["messages"][1]["arrivedAt"], "2026-12-28T08:00:00Z");
    assert_eq!(out["newestBody"]["messageId"], json!(5));
    assert_eq!(out["newestBody"]["text"], "Your code is\n1234\nBye & thanks \u{2713}");
    let searches: Vec<(Value, Value)> = calls.iter().filter(|c| c["op"] == "mail.serverSearch").map(|c| (c["params"]["mailboxId"].clone(), c["params"]["query"].clone())).collect();
    assert_eq!(searches, [
        (json!(70), json!("after:1798365600 from:\"run pod\"")),
        (json!(80), json!("run pod")),
        (json!(81), json!("run pod")),
    ]);
}

#[test]
fn one_failing_account_is_said_and_all_failing_is_an_error() {
    let (out, _) = run_bound("findNewMail", json!({ "includeBody": false }), reply(|p| match p["accountId"].as_i64() {
        Some(7) => Err(("failed".into(), "IMAP error: gone".into())),
        _ => Ok(json!([])),
    }));
    let out = out.unwrap();
    assert_eq!(out["messages"], json!([]));
    assert_eq!(out["newestBody"], Value::Null);
    assert_eq!(out["searched"][0]["error"], "IMAP error: gone");
    assert_eq!(out["searched"][1]["error"], Value::Null);
    let (out, _) = run_bound("findNewMail", json!({}), reply(|_| Err(("failed".into(), "IMAP error: gone".into()))));
    let err = out.unwrap_err();
    assert_eq!(err.code.as_deref(), Some("EMAIL_SERVER_SEARCH_FAILED"));
    assert!(err.message.contains("me@example.com: IMAP error: gone"));
}

#[test]
fn mail_the_person_sent_is_not_mail_that_arrived() {
    let (out, _) = run_bound("findNewMail", json!({ "accountId": 7, "includeBody": false }), reply(|_| {
        let mut sent = mail(1, "Me@example.com", "To Bob", "2026-12-28T08:00:00+00:00");
        sent["toAddresses"] = json!("[\"bob@example.net\"]");
        Ok(json!([sent, mail(2, "me@example.com", "Note to self", "2026-12-28T07:00:00+00:00")]))
    }));
    assert_eq!(out.unwrap()["messages"].as_array().unwrap().iter().map(|m| m["id"].clone()).collect::<Vec<_>>(), [json!(2)]);
}
