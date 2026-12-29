//! RightPlace's own search (Quick Nav, Home search, Quick Search, `rprp search`)
//! asks each Email Applet for its mail: the provider `role: "search"` of
//! `applet.json` names `answerSearch`, and Core calls it once for every Email
//! Applet with `{ operation: "search", params: <the search request> }`.
//!
//! The call is for one Email Applet, as every call that reads mail is
//! (`scope.rs`): only the accounts that Applet lists are searched, with the
//! same statement and the same literal query as `search` (`search_body`). A
//! row leads to the calling Applet
//! (`/tab/resource/<id>?mail=<message id>&account=<id>&mailbox=<id>`, read by the
//! page's `linkedMail`): the page opens the mail in its own account and mailbox, so
//! its body, an answer and a move go there. The ids are local rows: the route is made
//! and used on the same computer, and nothing is stored.

use crate::{db, scope, R};
use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Value};
use std::collections::HashMap;

/// Rows asked of each account, and rows answered in all.
const LIMIT: usize = 10;
const CATEGORY: &str = "email";

pub fn answer_search(ctx: &Ctx, input: Value) -> R {
    let request = &input["params"];
    let query = request["query"].as_str().unwrap_or("").trim();
    let excluded = request["excludedCategories"].as_array().is_some_and(|list| list.iter().any(|c| c == CATEGORY));
    // The mail index matches whole words literally: a regular expression has no meaning in it.
    if query.is_empty() || request["useRegex"].as_bool() == Some(true) || excluded {
        return Ok(json!([]));
    }
    let Some(resource) = ctx.resource_id.as_deref().filter(|id| !id.is_empty()) else {
        return Ok(json!([]));
    };
    let mut found: Vec<Value> = Vec::new();
    for account in scope::bound_accounts(ctx)?.unwrap_or_default() {
        let rows = crate::search_body(ctx, json!({ "query": query, "accountId": account, "limit": LIMIT }))?;
        found.extend(rows.as_array().cloned().unwrap_or_default());
    }
    if found.is_empty() {
        return Ok(json!([]));
    }
    let total = found.len();
    // Each account answered best match first; between accounts the newest mail leads.
    found.sort_by(|a, b| b["date"].as_str().cmp(&a["date"].as_str()));
    found.truncate(LIMIT);
    let mailboxes = mailboxes_of(ctx, &found)?;
    let hits: Vec<Value> = found.iter().filter_map(|row| hit(resource, row, &mailboxes)).collect();
    Ok(json!([{ "category": CATEGORY, "label": "Email Messages", "hits": hits, "totalInCategory": total }]))
}

/// A mailbox that holds each mail: the inbox first, then a folder of its own (Sent, a
/// label), then Gmail's collections, which hold mail of the others too.
fn mailboxes_of(ctx: &Ctx, rows: &[Value]) -> Result<HashMap<i64, i64>, MethodError> {
    let ids: Vec<Value> = rows.iter().map(|row| row["id"].clone()).collect();
    let marks = vec!["?"; ids.len()].join(",");
    let sql = format!(
        "SELECT mm.message_id, mm.mailbox_id FROM message_mailbox mm JOIN mailbox b ON b.id = mm.mailbox_id \
         WHERE mm.message_id IN ({marks}) \
         ORDER BY CASE b.role WHEN 'inbox' THEN 0 WHEN 'all' THEN 2 WHEN 'important' THEN 3 WHEN 'starred' THEN 3 ELSE 1 END, mm.mailbox_id"
    );
    let mut first = HashMap::new();
    for row in db::query(ctx, &sql, ids)? {
        if let (Some(message), Some(mailbox)) = (row["message_id"].as_i64(), row["mailbox_id"].as_i64()) {
            first.entry(message).or_insert(mailbox);
        }
    }
    Ok(first)
}

/// One mail as a row of RightPlace's search (`SearchHit`, camelCase).
fn hit(resource: &str, row: &Value, mailboxes: &HashMap<i64, i64>) -> Option<Value> {
    let id = row["id"].as_i64()?;
    let text = |key: &str| row[key].as_str().map(str::trim).filter(|s| !s.is_empty());
    let from = text("fromName").or(text("fromAddress")).unwrap_or("Unknown");
    let subtitle = match text("date") {
        Some(date) => format!("{from} · {}", date.get(..10).unwrap_or(date)),
        None => from.to_owned(),
    };
    let place = match (row["accountId"].as_i64(), mailboxes.get(&id)) {
        (Some(account), Some(mailbox)) => format!("&account={account}&mailbox={mailbox}"),
        _ => String::new(),
    };
    Some(json!({
        "id": format!("mail:{id}"),
        "title": text("subject").unwrap_or("(no subject)"),
        "subtitle": subtitle,
        "category": CATEGORY,
        "route": format!("/tab/resource/{resource}?mail={id}{place}"),
        "matchSnippet": text("snippet"),
        "icon": null,
        "score": 1.0,
        "projectId": null,
        "projectName": null,
        "resourceId": resource,
        "resourceType": "email",
    }))
}
