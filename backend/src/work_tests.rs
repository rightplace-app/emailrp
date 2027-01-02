//! Reading, writing and tidying mail on a real SQLite, with the other mail
//! operations recorded and answered here.

use super::*;
use crate::{read, table_tests::{run, MAIL}};
use rp_applet_guest::testing::set_op_handler;
use rusqlite::Connection;
use std::{cell::RefCell, rc::Rc};

const MORE: &str = "
CREATE TABLE identity (account_id INTEGER, email TEXT);
CREATE TABLE signature (id INTEGER PRIMARY KEY, body_html TEXT);
CREATE TABLE account_signature (account_id INTEGER, signature_id INTEGER);
CREATE TABLE message_body (message_id INTEGER PRIMARY KEY, body_text TEXT, body_html TEXT, raw_headers TEXT, body_blob_sha256 TEXT, last_accessed_at TEXT);
CREATE TABLE message_mime_part (id INTEGER PRIMARY KEY, message_id INTEGER, part_spec TEXT, filename TEXT, media_type TEXT, content_id TEXT, octets INTEGER, is_inline INTEGER, disposition TEXT, downloaded_blob_sha256 TEXT);
ALTER TABLE attachment ADD COLUMN blob_sha256 TEXT;
ALTER TABLE attachment ADD COLUMN offline_pinned INTEGER;
ALTER TABLE draft_attachment ADD COLUMN filename TEXT;
ALTER TABLE draft_attachment ADD COLUMN mime_type TEXT;
ALTER TABLE draft_attachment ADD COLUMN size INTEGER;
ALTER TABLE draft_attachment ADD COLUMN blob_sha256 TEXT;
ALTER TABLE draft ADD COLUMN identity_id INTEGER;
ALTER TABLE draft ADD COLUMN in_reply_to_message_id INTEGER;
ALTER TABLE draft ADD COLUMN subject TEXT;
ALTER TABLE draft ADD COLUMN to_addresses TEXT;
ALTER TABLE draft ADD COLUMN cc_addresses TEXT;
ALTER TABLE draft ADD COLUMN bcc_addresses TEXT;
ALTER TABLE draft ADD COLUMN body_text TEXT;
ALTER TABLE draft ADD COLUMN body_html TEXT;
ALTER TABLE message_mailbox ADD COLUMN is_flagged INTEGER;
ALTER TABLE message_mailbox ADD COLUMN is_answered INTEGER;
UPDATE message_mailbox SET is_flagged = 0, is_answered = 0, is_seen = 0;
UPDATE message SET subject = 'Invoice 100%', to_addresses = '[\"me@example.com\",\"Ann <ann@example.net>\"]', cc_addresses = '[\"boss@example.com\",\"WORK@example.org\"]' WHERE id = 100;
INSERT INTO mailbox (id, account_id, role, name, total_messages) VALUES (4, 1, 'sent', 'Sent', 1), (5, 1, 'trash', 'Trash', 0);
INSERT INTO message_body (message_id, body_text) VALUES (100, 'Pay by Friday.'), (110, 'Yes.

On Mon, 1 Dec 2026 at 10:00, Bob <bob@example.net> wrote:
> Lunch?');
INSERT INTO message_mime_part VALUES (1, 100, '2', 'Invoice.pdf', 'application/pdf', NULL, 900, 0, 'attachment', NULL), (2, 100, '3', 'items.csv', 'text/csv', NULL, 8, 0, 'attachment', NULL), (3, 100, '1.2', 'logo.png', 'image/png', 'x', 5, 1, 'inline', NULL);
";

type Calls = Rc<RefCell<Vec<(String, Value)>>>;

/// An Applet with the accounts 1 (me@example.com) and 2 (work@example.org).
fn applet(more: &str) -> (Ctx, Calls) {
    let mail = Connection::open_in_memory().unwrap();
    mail.execute_batch(MAIL).unwrap();
    mail.execute_batch(MORE).unwrap();
    mail.execute_batch(more).unwrap();
    let calls: Calls = Rc::default();
    let seen = calls.clone();
    set_op_handler(move |op, p| {
        let sql = p["sql"].as_str().unwrap_or("");
        let fail = |e: String| ("failed".to_owned(), e);
        if !op.starts_with("mail.db") && op != "resource.getConfig" {
            seen.borrow_mut().push((op.to_owned(), p.clone()));
        }
        match op {
            "resource.getConfig" => Ok(json!({ "emailAddresses": ["me@example.com", "work@example.org"] })),
            "mail.dbQuery" => run(&mail, sql, &p["params"]).map(|rows| json!({ "rows": rows })).map_err(fail),
            "mail.dbExec" => run(&mail, sql, &p["params"]).map(|_| json!({ "lastInsertId": mail.last_insert_rowid() })).map_err(fail),
            "mail.fetchAttachment" => Ok(json!({ "id": 77, "mimeType": "text/csv", "size": 8, "blobSha256": "ab" })),
            "mail.blobGet" => Ok(json!({ "bytesBase64": "7J2066aELDEK" })),
            "mail.stageAttachmentsForDrag" => Ok(json!(["/tmp/x/items.csv"])),
            "mail.saveDraft" => {
                let i = &p["input"];
                let list = |k: &str| if i[k].is_null() { Value::Null } else { json!(i[k].to_string()) };
                run(
                    &mail,
                    "INSERT INTO draft (id, account_id, subject, to_addresses, cc_addresses, bcc_addresses, body_text, body_html, in_reply_to_message_id) VALUES (50, ?, ?, ?, ?, ?, ?, ?, ?)",
                    &json!([i["accountId"], i["subject"], list("to"), list("cc"), list("bcc"), i["bodyText"], i["bodyHtml"], i["inReplyToMessageId"]]),
                )
                .unwrap();
                for id in i["attachmentIds"].as_array().unwrap() {
                    run(&mail, "UPDATE draft_attachment SET draft_id = 50 WHERE id = ?", &json!([id])).unwrap();
                }
                Ok(json!({ "id": 50 }))
            }
            "mail.fetchBody" | "mail.send" | "mail.archiveMessages" | "mail.moveMessages" | "mail.setFlags" => Ok(Value::Null),
            "mail.serverSearch" => Err(("failed".into(), "IMAP error: gone".into())),
            "mail.addDraftFile" => Err(("unsupported".into(), "operation mail.addDraftFile is not available to portable methods".into())),
            other => panic!("unexpected op {other}"),
        }
    });
    (Ctx { applet_id: APPLET_ID.to_owned(), resource_id: Some("res-1".into()) }, calls)
}

fn call(ctx: &Ctx, verb: &str, params: Value) -> Value {
    handler(verb).unwrap()(ctx, params).unwrap_or_else(|e| panic!("{verb}: {:?} {}", e.code, e.message))
}

fn refused(ctx: &Ctx, verb: &str, params: Value) -> String {
    handler(verb).unwrap()(ctx, params).unwrap_err().code.unwrap_or_default()
}

fn of<'a>(calls: &'a [(String, Value)], op: &str) -> Vec<&'a Value> {
    calls.iter().filter(|(o, _)| o == op).map(|(_, p)| p).collect()
}

#[test]
fn quoted_mail_is_left_out_of_an_answer() {
    let cut = |t: &str| read::without_quotes(t);
    assert_eq!(cut("Yes.\nOn Mon, 1 Dec 2026, Bob\n<b@x.y> wrote:\n> Lunch?"), ("Yes.".into(), true));
    assert_eq!(cut("네.\n2026년 12월 1일 (월) 오전 1:50, 밥 <b@x.y>님이 작성:\n> 점심?"), ("네.".into(), true));
    assert_eq!(cut("Ok\nFrom: Bob\nSent: Monday\nTo: Me\nSubject: Lunch\nLunch?"), ("Ok".into(), true));
    // Not a quote: a heading, a sentence, a mail that is only a quote.
    for whole in ["From: 10 am\nTo: 12 am", "On Monday we meet.\nBring lunch.", "> only this"] {
        assert_eq!(cut(whole), (whole.into(), false));
    }
}

#[test]
fn links_and_the_way_out_of_a_newsletter_are_found() {
    let html = r##"<a class="b" HREF='https://a.b/x?a=1&amp;b=2'><img src=q></a><a href="https://a.b/x?a=1&amp;b=2">Sign <b>in</b></a>
<a data-href="https://no.no" href=https://a.b/u>수신거부</a><a href="#top">Top</a><abbr>x</abbr><a href="javascript:x()">No</a>"##;
    let found = read::links("", html);
    assert_eq!(found, [json!({ "text": "Sign in", "url": "https://a.b/x?a=1&b=2" }), json!({ "text": "수신거부", "url": "https://a.b/u" })]);
    assert_eq!(read::unsubscribe(&found)["url"], "https://a.b/u");
    assert_eq!(read::unsubscribe(&found[..1]), Value::Null);
    assert_eq!(read::links("Go to (https://c.d/e).", ""), [json!({ "text": "", "url": "https://c.d/e" })]);
}

#[test]
fn several_mails_or_a_conversation_are_read_in_one_call() {
    let (ctx, _) = applet("");
    let out = call(&ctx, "readMessages", json!({ "messageIds": [110, 100] }));
    assert_eq!(out["messages"][0]["text"], "Yes.");
    assert_eq!(out["messages"][0]["quotedLeftOut"], true);
    assert_eq!(out["messages"][1]["attachments"], json!([
        { "partSpec": "2", "filename": "Invoice.pdf", "mimeType": "application/pdf", "size": 900 },
        { "partSpec": "3", "filename": "items.csv", "mimeType": "text/csv", "size": 8 },
    ]));
    let thread = call(&ctx, "readMessages", json!({ "threadId": 11 }));
    assert_eq!(thread["messages"].as_array().unwrap().iter().map(|m| m["id"].clone()).collect::<Vec<_>>(), [json!(110), json!(111)]);
    assert_eq!(refused(&ctx, "readMessages", json!({})), "EMAIL_BAD_REQUEST");
    assert_eq!(refused(&ctx, "readMessages", json!({ "messageIds": [100, 900] })), scope::NOT_IN_ACCOUNT);
}

#[test]
fn an_attachment_is_named_and_its_text_is_read() {
    let (ctx, _) = applet("");
    let out = call(&ctx, "readAttachment", json!({ "messageId": 100, "name": "items" }));
    assert_eq!((out["text"].as_str(), out["path"].as_str()), (Some("이름,1\n"), Some("/tmp/x/items.csv")));
    let err = handler("readAttachment").unwrap()(&ctx, json!({ "messageId": 100 })).unwrap_err();
    assert!(err.message.contains("Invoice.pdf (partSpec 2), items.csv (partSpec 3)"), "{}", err.message);
    assert!(!err.message.contains("logo.png"), "{}", err.message);
    // A small picture inside the text is read when its part is named.
    assert_eq!(call(&ctx, "readAttachment", json!({ "messageId": 100, "partSpec": "1.2" }))["filename"], "logo.png");
    assert_eq!(refused(&ctx, "readAttachment", json!({ "messageId": 100, "partSpec": "9" })), "EMAIL_ATTACHMENT_NOT_FOUND");
    let (ctx, _) = applet("INSERT INTO message_mime_part VALUES (9, 110, '2', 'sign.png', 'image/png', 'c', 90, 1, 'inline', NULL);");
    let err = handler("readAttachment").unwrap()(&ctx, json!({ "messageId": 110 })).unwrap_err();
    assert!(err.message.contains("only small pictures inside its text") && err.message.contains("sign.png (partSpec 2)"), "{}", err.message);
    assert_eq!(refused(&ctx, "readAttachment", json!({ "messageId": 110 })), "EMAIL_ATTACHMENT_NOT_FOUND");
}

#[test]
fn a_reply_to_all_leaves_the_person_out_and_goes_out_as_it_was_shown() {
    let (ctx, calls) = applet("INSERT INTO signature VALUES (1, '<b>Me</b>'); INSERT INTO account_signature VALUES (1, 1); UPDATE message SET reply_to = '[\"pay@acme.com\"]' WHERE id = 100;");
    let shown = call(&ctx, "prepareDraft", json!({ "mode": "replyAll", "messageId": 100, "text": "Paid & done.\nThe receipt is attached.\n\nMe", "attachments": [{ "messageId": 100, "name": "items" }] }));
    assert_eq!(shown["to"], json!(["pay@acme.com"]));
    // Neither account of the person is copied, also not in capitals.
    assert_eq!(shown["cc"], json!(["Ann <ann@example.net>", "boss@example.com"]));
    assert_eq!(shown["subject"], "Re: Invoice 100%");
    assert_eq!(shown["attachments"], json!([{ "filename": "items.csv", "size": 8 }]));
    assert_eq!(shown["warnings"], json!([]));
    let saved = of(&calls.borrow(), "mail.saveDraft")[0]["input"].clone();
    assert!(saved["bodyHtml"].as_str().unwrap().starts_with("<p>Paid &amp; done.<br>The receipt is attached.</p><p>Me</p><br><div class=\"rp-signature\""));
    assert!(saved["bodyText"].as_str().unwrap().ends_with("wrote:\n> Pay by Friday."));
    assert_eq!(saved["inReplyToMessageId"], 100);

    let sent = call(&ctx, "sendDraft", json!({ "draftId": shown["draftId"] }));
    assert_eq!((sent["sent"].clone(), sent["attachments"].clone()), (json!(true), json!(1)));
    let mail = of(&calls.borrow(), "mail.send")[0]["input"].clone();
    for (sent, kept) in [("to", "to"), ("cc", "cc"), ("subject", "subject"), ("bodyText", "bodyText"), ("bodyHtml", "bodyHtml"), ("inReplyTo", "inReplyToMessageId")] {
        assert_eq!(mail[sent], saved[kept], "{sent}");
    }
    assert_eq!((mail["draftId"].clone(), mail["accountId"].clone()), (json!(50), json!(1)));
}

#[test]
fn a_draft_is_checked_before_it_is_kept_or_sent() {
    let (ctx, calls) = applet("INSERT INTO draft (id, account_id, subject) VALUES (60, 1, 'x'), (61, 9, 'x');");
    assert_eq!(refused(&ctx, "prepareDraft", json!({ "to": ["a@b.c"], "text": "x" })), scope::ACCOUNT_REQUIRED);
    assert_eq!(refused(&ctx, "prepareDraft", json!({ "accountId": 1, "to": ["nobody"], "text": "x" })), "EMAIL_BAD_REQUEST");
    assert_eq!(refused(&ctx, "prepareDraft", json!({ "accountId": 1, "mode": "reply" })), "EMAIL_BAD_REQUEST");
    assert_eq!(refused(&ctx, "prepareDraft", json!({ "accountId": 1, "attachments": [{ "messageId": 900 }] })), scope::NOT_IN_ACCOUNT);
    assert_eq!(refused(&ctx, "prepareDraft", json!({ "accountId": 1, "files": [{ "name": "a.txt", "contentBase64": "YQ==" }] })), "EMAIL_FILES_NOT_SUPPORTED");
    assert_eq!(refused(&ctx, "sendDraft", json!({ "draftId": 60 })), "EMAIL_DRAFT_INCOMPLETE");
    assert_eq!(refused(&ctx, "sendDraft", json!({ "draftId": 61 })), scope::NOT_IN_ACCOUNT);
    assert!(of(&calls.borrow(), "mail.saveDraft").is_empty() && of(&calls.borrow(), "mail.send").is_empty());
    let shown = call(&ctx, "prepareDraft", json!({ "accountId": 1, "text": "See attached." }));
    assert_eq!(shown["warnings"].as_array().unwrap().len(), 3);
}

#[test]
fn a_forward_takes_the_mail_and_its_attachments_along() {
    let (ctx, calls) = applet("");
    let shown = call(&ctx, "prepareDraft", json!({ "mode": "forward", "messageId": 100, "to": ["ann@example.net"], "text": "FYI" }));
    assert_eq!(shown["subject"], "Fwd: Invoice 100%");
    assert_eq!(shown["attachments"].as_array().unwrap().len(), 2);
    let saved = of(&calls.borrow(), "mail.saveDraft")[0]["input"].clone();
    assert!(saved["bodyText"].as_str().unwrap().contains("--- Forwarded message ---\nFrom: Acme Billing <Billing@acme.com>"));
    assert_eq!(saved["inReplyToMessageId"], Value::Null);
}

const RECENT: &str = "
INSERT INTO message (id, account_id, thread_id, date, from_address, to_addresses, category, subject) VALUES
 (200, 1, 20, strftime('%Y-%m-%dT%H:%M:%S', 'now', '-2 days'), 'ann@example.net', '[\"me@example.com\"]', 'person', 'Question'),
 (201, 1, 21, strftime('%Y-%m-%dT%H:%M:%S', 'now', '-1 days'), 'noreply@shop.com', '[\"me@example.com\"]', 'person', 'Order'),
 (202, 1, 22, strftime('%Y-%m-%dT%H:%M:%S', 'now', '-6 days'), 'bob@example.net', '[\"me@example.com\"]', 'person', 'Offer'),
 (203, 1, 22, strftime('%Y-%m-%dT%H:%M:%S', 'now', '-5 days'), 'Me@example.com', '[\"bob@example.net\"]', 'person', 'Re: Offer'),
 (204, 1, 23, strftime('%Y-%m-%dT%H:%M:%S', 'now', '-5 days'), 'news@paper.com', '[\"me@example.com\"]', 'newsletter', 'Daily'),
 (205, 1, 24, strftime('%Y-%m-%dT%H:%M:%S', 'now', '-4 days'), 'news@paper.com', '[\"me@example.com\"]', 'newsletter', 'Daily 2');
INSERT INTO message_mailbox (message_id, mailbox_id, uid, is_seen, is_flagged, is_answered) VALUES (200, 3, 200, 0, 0, 0), (201, 3, 201, 0, 0, 0), (202, 3, 202, 1, 0, 1), (203, 4, 1, 1, 0, 0), (204, 3, 204, 0, 0, 0), (205, 3, 205, 1, 1, 0);
INSERT INTO thread_mailbox (thread_id, mailbox_id, latest_date) SELECT m.thread_id, x.mailbox_id, MAX(m.date) FROM message m JOIN message_mailbox x ON x.message_id = m.id WHERE m.id >= 200 GROUP BY 1, 2;
";

#[test]
fn waiting_goes_by_who_wrote_last() {
    let (ctx, _) = applet(RECENT);
    let ids = |v: Value| v["conversations"].as_array().unwrap().iter().map(|c| c["messageId"].as_i64().unwrap()).collect::<Vec<_>>();
    // Ann was never written to: a stranger, counted and shown when asked for.
    let mine = call(&ctx, "listWaiting", json!({ "withinDays": 7 }));
    assert_eq!((mine["fromStrangers"].clone(), ids(mine)), (json!(1), Vec::new()));
    let all = call(&ctx, "listWaiting", json!({ "withinDays": 7, "everyone": true }));
    assert_eq!(all["conversations"][0]["daysWaiting"], 2);
    assert_eq!(ids(all), [200]);
    let (ctx, _) = applet(&format!("{RECENT} UPDATE message SET to_addresses = '[\"bob@example.net\", \"Ann@example.net\"]' WHERE id = 203;"));
    assert_eq!(ids(call(&ctx, "listWaiting", json!({ "withinDays": 7 }))), [200]);
    assert_eq!(ids(call(&ctx, "listWaiting", json!({ "waitingFor": "others", "withinDays": 7 }))), [203]);
    assert_eq!(ids(call(&ctx, "listWaiting", json!({ "waitingFor": "others", "withinDays": 7, "olderThanDays": 6 }))), Vec::<i64>::new());
    let senders = call(&ctx, "listSenders", json!({ "category": "newsletter", "withinDays": 7 }));
    assert_eq!(senders["senders"].as_array().unwrap().len(), 1);
    assert_eq!((senders["senders"][0]["messages"].clone(), senders["senders"][0]["newestMessageId"].clone(), senders["senders"][0]["unread"].clone()), (json!(2), json!(205), json!(1)));
    let strangers = call(&ctx, "listSenders", json!({ "neverWrittenTo": true, "withinDays": 7 }));
    assert_eq!(strangers["senders"].as_array().unwrap().iter().map(|s| s["address"].clone()).collect::<Vec<_>>(), [json!("news@paper.com"), json!("noreply@shop.com")]);
}

#[test]
fn tidying_shows_first_and_does_what_was_confirmed() {
    let (ctx, calls) = applet(RECENT);
    let ask = |more: Value| {
        let mut params = json!({ "accountId": 1, "action": "archive", "category": "newsletter", "newerThanDays": 7 });
        params.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        params
    };
    let look = call(&ctx, "tidyMail", ask(json!({})));
    // The starred one stays.
    assert_eq!((look["matched"].clone(), look["starredKept"].clone(), look["applied"].clone(), look["sample"][0]["id"].clone()), (json!(1), json!(1), json!(0), json!(204)));
    assert_eq!(refused(&ctx, "tidyMail", ask(json!({ "apply": true }))), "EMAIL_TIDY_NOT_CONFIRMED");
    assert_eq!(refused(&ctx, "tidyMail", ask(json!({ "apply": true, "expected": 1, "includeStarred": true }))), "EMAIL_TIDY_CHANGED");
    assert!(calls.borrow().is_empty());
    let done = call(&ctx, "tidyMail", ask(json!({ "apply": true, "expected": 1 })));
    assert_eq!((done["applied"].clone(), done["remaining"].clone(), done["messageIds"].clone()), (json!(1), json!(0), json!([204])));
    assert_eq!(of(&calls.borrow(), "mail.archiveMessages"), [&json!({ "messageIds": [204], "mailboxId": 3 })]);

    call(&ctx, "tidyMail", ask(json!({ "action": "trash", "apply": true, "expected": 1 })));
    assert_eq!(of(&calls.borrow(), "mail.moveMessages")[0]["input"], json!({ "messageIds": [204], "fromMailboxId": 3, "toMailboxId": 5 }));
    call(&ctx, "tidyMail", json!({ "accountId": 1, "action": "markRead", "from": "PAPER.com", "apply": true, "expected": 1 }));
    assert_eq!(of(&calls.borrow(), "mail.setFlags")[0]["input"], json!({ "messageIds": [204], "mailboxId": 3, "isSeen": true }));
    assert_eq!(call(&ctx, "tidyMail", json!({ "accountId": 1, "action": "trash", "senders": ["News@paper.com", "noreply@shop.com"] }))["matched"], 2);
    assert_eq!(refused(&ctx, "tidyMail", json!({ "accountId": 1, "action": "trash", "mailbox": "trash", "from": "x" })), "EMAIL_BAD_REQUEST");
    assert_eq!(refused(&ctx, "tidyMail", json!({ "accountId": 1, "action": "trash", "unread": true })), "EMAIL_TIDY_TOO_WIDE");
    assert_eq!(refused(&ctx, "tidyMail", json!({ "accountId": 1, "action": "markRead", "messageIds": [900] })), scope::NOT_IN_ACCOUNT);
}

#[test]
fn one_search_covers_the_accounts_and_asks_the_server_last() {
    let (ctx, calls) = applet("UPDATE account SET provider = 'gmail'; UPDATE message SET subject = 'Lunch 50%' WHERE id = 110;
        INSERT INTO mailbox (id, account_id, role, name, total_messages) VALUES (6, 2, 'inbox', 'INBOX', 1), (7, 1, 'all', 'All Mail', 9);
        INSERT INTO message (id, account_id, thread_id, date, from_address, subject, to_addresses) VALUES (300, 2, 30, '2026-12-08T10:00:00+00:00', 'ann@example.net', 'Lunch', '[]'), (301, 1, 31, '2611-01-01T00:00:00+00:00', 'x@y.z', 'Lunch odd', '[]'), (302, 1, 32, '2026-12-10T10:00:00+00:00', 'x@y.z', 'Lunch bin', '[]');
        INSERT INTO message_mailbox (message_id, mailbox_id, uid) VALUES (300, 6, 1), (301, 3, 105), (302, 5, 1);");
    let ids = |v: &Value| v["messages"].as_array().unwrap().iter().map(|m| m["id"].as_i64().unwrap()).collect::<Vec<_>>();
    let found = call(&ctx, "findMail", json!({ "subject": "lunch" }));
    // The bin is left out; the impossible date stands where it arrived.
    assert_eq!(ids(&found), [300, 110, 301]);
    assert_eq!(found["messages"][2]["date"], "2026-12-01T10:00");
    assert_eq!((found["messages"][1]["to"].clone(), found["askedServer"].clone()), (json!("team@example.com"), json!(false)));
    assert_eq!(ids(&call(&ctx, "findMail", json!({ "subject": "50%" }))), [110]);
    assert_eq!(ids(&call(&ctx, "findMail", json!({ "mailbox": "trash", "accountId": 1 }))), [302]);
    let page = call(&ctx, "findMail", json!({ "mailbox": "inbox", "limit": 2 }));
    assert_eq!((ids(&page), page["more"].clone()), (vec![120, 300], json!(true)));
    assert!(calls.borrow().is_empty());
    let none = call(&ctx, "findMail", json!({ "from": "nobody", "after": "2026-12-01", "hasAttachment": true }));
    assert_eq!((none["askedServer"].clone(), none["errors"][0]["error"].clone()), (json!(true), json!("IMAP error: gone")));
    assert_eq!(of(&calls.borrow(), "mail.serverSearch")[0]["query"], "from:\"nobody\" after:2026/12/01 has:attachment");
}

#[test]
fn a_mail_from_the_persons_other_account_is_answered_to_that_account() {
    let (ctx, _) = applet("UPDATE message SET from_address = 'work@example.org' WHERE id = 100;");
    assert_eq!(call(&ctx, "prepareDraft", json!({ "mode": "reply", "messageId": 100, "text": "Ok" }))["to"], json!(["work@example.org"]));
    // Their own mail in a conversation goes on to its recipient.
    let (ctx, _) = applet("");
    assert_eq!(call(&ctx, "prepareDraft", json!({ "mode": "reply", "messageId": 110, "text": "And Friday?" }))["to"], json!(["team@example.com"]));
}

#[test]
fn twenty_long_mails_stay_one_answer_and_photos_are_attachments() {
    let mut more = String::from("INSERT INTO message_mime_part VALUES (9, 110, '2', 'IMG_1.jpg', 'image/jpeg', 'c', 90000, 1, 'inline', NULL); UPDATE message SET has_attachments = 1 WHERE id = 110;");
    for id in 400..420 {
        let link = "x".repeat(250);
        more.push_str(&format!("INSERT INTO message (id, account_id, thread_id, date, from_address, has_attachments) VALUES ({id}, 1, {id}, '2026-12-01T10:00:00', 'a@b.c', 0); INSERT INTO message_body (message_id, body_text, body_html) VALUES ({id}, '{}', '<a href=\"https://a.b/unsubscribe/{link}\">Out</a>');", "\u{ac00}".repeat(3000)));
    }
    let (ctx, _) = applet(&more);
    let out = call(&ctx, "readMessages", json!({ "messageIds": (400..420).collect::<Vec<_>>() }));
    assert!(out.to_string().len() < 20_000, "{}", out.to_string().len());
    assert!(out["messages"].as_array().unwrap().iter().all(|m| m["truncated"] == json!(true) && m["text"].as_str().unwrap().len() > 80));
    let whole = call(&ctx, "readMessages", json!({ "messageIds": [400], "maxChars": 5000 }));
    assert_eq!(whole["messages"][0]["text"].as_str().unwrap().chars().count(), 3000);
    assert_eq!(call(&ctx, "readMessages", json!({ "messageIds": [110] }))["messages"][0]["attachments"][0]["filename"], "IMG_1.jpg");
}

#[test]
fn a_gmail_server_search_keeps_to_the_mailbox_that_was_named() {
    let (ctx, calls) = applet(
        "ALTER TABLE mailbox ADD COLUMN path TEXT;
        UPDATE account SET provider = 'google' WHERE id = 1;
        INSERT INTO mailbox (id, account_id, role, name, path, total_messages) VALUES (6, 1, 'drafts', 'Drafts', '[Gmail]/Drafts', 1), (7, 1, NULL, 'Big Clients', 'Work/Big Clients', 1);",
    );
    let ask = |mailbox: &str| {
        calls.borrow_mut().clear();
        let answer = crate::find::find_mail(&ctx, json!({ "accountId": 1, "subject": "Invoice", "mailbox": mailbox, "server": "always" })).unwrap();
        let query = calls.borrow().iter().find(|(op, _)| op == "mail.serverSearch").map(|(_, p)| p["query"].as_str().unwrap().to_owned());
        (query, answer)
    };
    assert_eq!(ask("inbox").0.unwrap(), "subject:\"Invoice\" in:inbox");
    assert_eq!(ask("drafts").0.unwrap(), "subject:\"Invoice\" in:drafts");
    assert_eq!(ask("Big Clients").0.unwrap(), "subject:\"Invoice\" label:work-big-clients");
    // All Mail holds no Trash: the mail on this computer answers, and says so.
    let (query, answer) = ask("trash");
    assert_eq!(query, None);
    assert!(answer["errors"][0]["error"].as_str().unwrap().contains("Trash and Spam"), "{answer}");
}

#[test]
fn a_search_is_repeated_when_the_mail_store_was_busy() {
    let asked = Rc::new(RefCell::new(0));
    let count = asked.clone();
    set_op_handler(move |_, p| {
        *count.borrow_mut() += 1;
        match (*count.borrow(), p["query"].as_str()) {
            (1, _) => Err(("failed".into(), "Database error: database is locked".into())),
            (_, Some("bad")) => Err(("failed".into(), "IMAP error: gone".into())),
            _ => Ok(json!([])),
        }
    });
    let ctx = Ctx { applet_id: APPLET_ID.to_owned(), resource_id: None };
    assert!(invoke(&ctx, "email_server_search", json!({ "query": "x" })).is_ok());
    assert_eq!(*asked.borrow(), 2);
    assert!(invoke(&ctx, "email_server_search", json!({ "query": "bad" })).is_err());
    assert_eq!(*asked.borrow(), 3);
}

#[test]
fn a_read_that_core_stopped_is_asked_once_more() {
    let asked = Rc::new(RefCell::new(0));
    let count = asked.clone();
    set_op_handler(move |_, p| {
        *count.borrow_mut() += 1;
        match (*count.borrow(), p["sql"].as_str()) {
            (1, _) | (_, Some("slow")) => Err(("failed".into(), "Database error: interrupted".into())),
            _ => Ok(json!({ "rows": [] })),
        }
    });
    let ctx = Ctx { applet_id: APPLET_ID.to_owned(), resource_id: None };
    assert!(invoke(&ctx, "email_db_query", json!({ "sql": "SELECT 1", "params": [] })).is_ok());
    assert_eq!(*asked.borrow(), 2);
    let busy = invoke(&ctx, "email_db_query", json!({ "sql": "slow", "params": [] })).unwrap_err();
    assert_eq!(busy.code.as_deref(), Some("EMAIL_COMPUTER_BUSY"));
    assert_eq!(*asked.borrow(), 4);
}

#[test]
fn a_found_mail_is_read_in_the_same_call() {
    let (ctx, calls) = applet("");
    let found = call(&ctx, "findMail", json!({ "accountId": 1, "subject": "Invoice", "read": 3 }));
    assert_eq!(found["read"][0]["id"], json!(100), "{found}");
    assert_eq!(found["read"][0]["text"], "Pay by Friday.");
    assert_eq!(found["read"][0]["attachments"][0]["filename"], "Invoice.pdf");
    assert!(calls.borrow().is_empty(), "its text is here already");
    assert_eq!(call(&ctx, "findMail", json!({ "accountId": 1, "subject": "Invoice" }))["read"], json!([]));
}

#[test]
fn a_long_list_with_long_mails_stays_within_one_answer() {
    let mut more = String::new();
    for id in 1000..1050 {
        more.push_str(&format!(
            "INSERT INTO message (id, account_id, thread_id, subject, from_address, from_name, snippet, date) VALUES ({id}, 1, {id}, 'A long subject line about the plans for the {id}th week', 'somebody.with.a.name@example.net', 'Somebody With a Name', '{s}', '2026-12-01T10:00:00');
             INSERT INTO message_mailbox (message_id, mailbox_id, uid, is_seen, is_flagged) VALUES ({id}, 1, {id}, 0, 0);
             INSERT INTO message_body (message_id, body_text) VALUES ({id}, '{b}');",
            s = "words of the mail ".repeat(12),
            b = "긴 메일의 본문입니다. ".repeat(300),
        ));
    }
    let (ctx, _) = applet(&more);
    let found = call(&ctx, "findMail", json!({ "accountId": 1, "from": "somebody", "limit": 50, "read": 10 }));
    let read = found["read"].as_array().unwrap();
    assert_eq!(found["messages"].as_array().unwrap().len(), 50);
    assert!(!read.is_empty() && read.iter().all(|m| m["text"].as_str().unwrap().len() > 100));
    assert!(found.to_string().len() < 19_500, "{}", found.to_string().len());
}

#[test]
fn many_long_links_stay_within_one_answer() {
    let mut more = String::new();
    for id in 2000..2003 {
        let html: String = (0..40).map(|n| format!("<a href=\"https://news.example/{id}/{n}/{}\">Story {n}</a> ", "x".repeat(400))).collect();
        more.push_str(&format!(
            "INSERT INTO message (id, account_id, thread_id, subject, from_address, date) VALUES ({id}, 1, {id}, 'News', 'news@example.net', '2026-12-01T10:00:00');
             INSERT INTO message_body (message_id, body_html) VALUES ({id}, '{html}');"
        ));
    }
    let (ctx, _) = applet(&more);
    let got = call(&ctx, "readMessages", json!({ "messageIds": [2000, 2001, 2002], "includeLinks": true }));
    assert!(got.to_string().len() < 19_500, "{}", got.to_string().len());
    for m in got["messages"].as_array().unwrap() {
        let (kept, gone) = (m["links"].as_array().unwrap().len() as u64, m["linksLeftOut"].as_u64().unwrap());
        assert!(kept >= 5 && kept + gone == 40, "{kept} {gone}");
    }
}

#[test]
fn what_is_deleted_for_good_is_shown_to_the_person_first() {
    let (ctx, calls) = applet("INSERT INTO draft (id, account_id, subject, to_addresses) VALUES (60, 1, 'Offer', '[\"ann@example.net\"]'), (90, 9, 'Not ours', NULL);
INSERT INTO draft_attachment (id, draft_id, filename) VALUES (8, 60, 'price.pdf');");
    let ask = |verb: &str, params: Value| call(&ctx, "checkApproval", json!({ "method": format!("{APPLET_ID}.{verb}"), "params": params, "caller": { "kind": "agent" } }));
    let mail = ask("deleteMessages", json!({ "messageIds": [110, 100, 100], "mailboxId": 3 }));
    assert_eq!((mail["answer"].as_str(), mail["title"].as_str(), mail["itemCount"].as_i64()), (Some("ask"), Some("Delete 2 messages for good"), Some(2)));
    assert!(mail["items"][0].as_str().unwrap().contains("Invoice 100%"), "{mail}");
    let draft = ask("deleteDraft", json!({ "draftId": 60 }));
    assert_eq!(draft["items"], json!(["Offer · to ann@example.net", "Attachment: price.pdf"]));
    let tag = ask("deleteTag", json!({ "input": { "tagId": 5 } }));
    assert_eq!(tag["title"], "Delete the tag \"Client\"");
    // A change after the question gives another state.
    db::exec(&ctx, "UPDATE draft SET body_text = 'More' WHERE id = 60", vec![]).unwrap();
    db::exec(&ctx, "DELETE FROM message_tag WHERE tag_id = 5", vec![]).unwrap();
    assert_ne!(ask("deleteDraft", json!({ "draftId": 60 }))["state"], draft["state"]);
    assert_ne!(ask("deleteTag", json!({ "input": { "tagId": 5 } }))["state"], tag["state"]);
    assert_eq!(ask("deleteMessages", json!({ "messageIds": [100, 110], "mailboxId": 3 }))["state"], mail["state"]);
    // Not there, of an account this Applet does not have, or another method: nobody is asked.
    for (verb, params) in [
        ("deleteMessages", json!({ "messageIds": [100], "mailboxId": 5 })),
        ("deleteMessages", json!({ "messageIds": [900], "mailboxId": 90 })),
        ("deleteMessages", json!({ "messageIds": [100, 110.0], "mailboxId": 3 })),
        ("deleteDraft", json!({ "draftId": 90 })),
        ("deleteDraft", json!({ "draftId": 61 })),
        ("deleteTag", json!({ "input": { "tagId": 6 } })),
        ("send", json!({})),
    ] {
        assert_eq!(ask(verb, params)["answer"], "refuse", "{verb}");
    }
    assert!(calls.borrow().iter().all(|(op, _)| op.starts_with("resourceDb")), "the check only reads");
}
