//! What the person is asked before an agent, or another Applet, deletes something for good
//! (`approval: "check"`). It only reads. It names all that goes, and `state` holds what it is
//! now: a change after the question stops the call.

use crate::{compose, db, read, schema, scope, table, R};
use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Value};
use std::hash::{DefaultHasher, Hash, Hasher};

const CHUNK: usize = 400;
/// The most messages one request can name.
const MOST: usize = 2000;

fn refuse(reason: &str) -> Value {
    json!({ "answer": "refuse", "reason": reason })
}

fn question(action: &str, label: &str, title: String, items: Vec<String>, warning: &str, state: Value) -> Value {
    let mut print = DefaultHasher::new();
    state.to_string().hash(&mut print);
    json!({
        "answer": "ask", "action": action, "actionLabel": label, "title": title,
        "itemCount": items.len(), "items": items, "warning": warning, "state": format!("{:016x}", print.finish()),
    })
}

fn text<'a>(row: &'a Value, key: &str) -> &'a str {
    row[key].as_str().map(str::trim).unwrap_or_default()
}

fn or<'a>(value: &'a str, other: &'a str) -> &'a str {
    if value.is_empty() { other } else { value }
}

pub fn check(ctx: &Ctx, params: Value) -> R {
    let method = params["method"].as_str().unwrap_or_default();
    let verb = method.rsplit('.').next().unwrap_or_default();
    let asked: fn(&Ctx, &Value) -> R = match verb {
        "deleteMessages" => messages,
        "deleteDraft" => draft,
        "deleteTag" => tag,
        "deleteTableColumn" => column,
        _ => return Ok(refuse("Email asks for nothing else.")),
    };
    // The same accounts and ids as the call itself may name.
    let question = scope::scope(ctx, verb, schema::params(verb, params["params"].clone())).and_then(|own| asked(ctx, &own));
    Ok(match question {
        Ok(question) => question,
        // The person is asked only about a call that can be done.
        Err(error) if error.code.is_some() => refuse(&error.message),
        Err(error) => return Err(error),
    })
}

fn messages(ctx: &Ctx, params: &Value) -> R {
    let named: Option<Vec<i64>> = params["messageIds"].as_array().into_iter().flatten().map(Value::as_i64).collect();
    // None is passed over: the call would take it all the same.
    let Some(mut ids) = named else { return Ok(refuse("messageIds must be whole numbers.")) };
    ids.sort_unstable();
    ids.dedup();
    if ids.len() > MOST {
        return Ok(refuse("These are too many messages for one request. Delete fewer at a time, or move them to the Trash."));
    }
    let mut rows = Vec::new();
    for chunk in ids.chunks(CHUNK) {
        let marks = vec!["?"; chunk.len()].join(",");
        let sql = format!(
            "SELECT m.id, m.subject, m.from_name, m.from_address, m.date FROM message m \
WHERE m.id IN ({marks}) AND EXISTS (SELECT 1 FROM message_mailbox x WHERE x.message_id = m.id AND x.mailbox_id = ?) ORDER BY m.id"
        );
        let args = chunk.iter().map(|id| json!(id)).chain([params["mailboxId"].clone()]).collect();
        rows.extend(db::query(ctx, &sql, args)?);
    }
    if rows.is_empty() || rows.len() != ids.len() {
        return Ok(refuse("Some of these messages are not in that mailbox any more. List them again."));
    }
    let items = rows
        .iter()
        .map(|row| {
            let from = or(text(row, "from_name"), or(text(row, "from_address"), "unknown sender"));
            format!("{} · {from} · {}", or(text(row, "subject"), "(no subject)"), text(row, "date"))
        })
        .collect();
    let title = if rows.len() == 1 { "Delete 1 message for good".to_owned() } else { format!("Delete {} messages for good", rows.len()) };
    Ok(question(
        "deleteMessages",
        "Delete mail for good",
        title,
        items,
        "The mail is deleted on the mail server too, with its attachments, and is not in the Trash.",
        json!([params["mailboxId"], ids]),
    ))
}

fn draft(ctx: &Ctx, params: &Value) -> R {
    let draft = compose::draft(ctx, &params["draftId"])?;
    let attachments = compose::attachments(ctx, &params["draftId"])?;
    let subject = or(text(&draft, "subject"), "(no subject)");
    let to = read::address_list(&draft, "to_addresses");
    let mut items = vec![format!("{subject} · to {}", if to.is_empty() { "nobody yet".to_owned() } else { to.join(", ") })];
    items.extend(attachments.iter().map(|file| format!("Attachment: {}", text(file, "filename"))));
    Ok(question(
        "deleteDraft",
        "Delete drafts",
        format!("Delete the draft \"{subject}\""),
        items,
        "The draft is deleted for good, in the Drafts folder of the mail server too.",
        json!([draft, attachments]),
    ))
}

fn tag(ctx: &Ctx, params: &Value) -> R {
    let id = &params["input"]["tagId"];
    let tag = db::query(ctx, "SELECT id, name FROM tag WHERE id = ?", vec![id.clone()])?;
    let name = tag.first().map(|tag| text(tag, "name")).ok_or_else(|| MethodError::coded("not_found", "There is no such tag."))?;
    let used = db::query(ctx, "SELECT COUNT(*) AS n FROM message_tag WHERE tag_id = ?", vec![id.clone()])?;
    let used = used.first().and_then(|row| row["n"].as_i64()).unwrap_or(0);
    Ok(question(
        "deleteTag",
        "Delete tags",
        format!("Delete the tag \"{name}\""),
        vec![format!("Messages that have it: {used}. They stay.")],
        "The tag goes from every message and cannot be brought back.",
        json!([id, name, used]),
    ))
}

fn column(ctx: &Ctx, params: &Value) -> R {
    let columns = table::list_columns(ctx, json!({}))?;
    let column = columns.as_array().into_iter().flatten().find(|column| column["id"] == params["id"]);
    let Some(column) = column else { return Ok(refuse("This Email Applet has no such column.")) };
    let values = table::fields(ctx, "SELECT COUNT(*) AS n, MAX(updated_at) AS last FROM cell_values WHERE column_id = ? AND value IS NOT NULL", json!([params["id"]]))?;
    let values = values.into_iter().next().unwrap_or(Value::Null);
    let name = text(column, "name");
    Ok(question(
        "deleteTableColumn",
        "Delete table columns",
        format!("Delete the column \"{name}\" and its values"),
        vec![format!("Values in it: {}. The mail stays.", values["n"].as_i64().unwrap_or(0))],
        "The values are deleted for good.",
        json!([column, values]),
    ))
}
