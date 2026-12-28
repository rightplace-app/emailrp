//! `../src/methods/db.ts`: the `email_db_query` / `email_db_exec` helpers and
//! the row mappers that reproduce the serialized shapes of the Rust store
//! structs.

use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Map, Value};

use crate::invoke;

pub const CONTACTS_DEFAULT_LIMIT: i64 = 50;
pub const MESSAGES_DEFAULT_LIMIT: i64 = 50;
pub const SEARCH_DEFAULT_LIMIT: i64 = 50;
pub const THREADS_DEFAULT_LIMIT: i64 = 50;

/// `dbQuery`: the rows of a guarded read.
pub fn query(ctx: &Ctx, sql: &str, params: Vec<Value>) -> Result<Vec<Value>, MethodError> {
    let res = invoke(ctx, "email_db_query", json!({ "sql": sql, "params": params }))?;
    if res.is_null() {
        return Err(MethodError::new("Cannot read properties of null (reading 'rows')"));
    }
    match &res["rows"] {
        Value::Array(rows) => Ok(rows.clone()),
        _ => Err(MethodError::new("email_db_query returned no rows")),
    }
}

/// `dbExec`: a guarded local write.
pub fn exec(ctx: &Ctx, sql: &str, params: Vec<Value>) -> Result<Value, MethodError> {
    invoke(ctx, "email_db_exec", json!({ "sql": sql, "params": params }))
}

/// `r.<column>`: a missing column reads as `undefined`, kept here as null.
fn col(r: &Value, key: &str) -> Value {
    r.get(key).cloned().unwrap_or(Value::Null)
}

/// `r.<column> !== 0`.
fn not_zero(r: &Value, key: &str) -> Value {
    Value::Bool(r.get(key).and_then(Value::as_f64) != Some(0.0))
}

/// `r.<column> !== null` (`undefined !== null` is true).
fn not_null(r: &Value, key: &str) -> bool {
    r.get(key).is_none_or(|v| !v.is_null())
}

/// `r.<column> ?? fallback`.
fn or(r: &Value, key: &str, fallback: &str) -> Value {
    match r.get(key) {
        Some(Value::Null) | None => json!(fallback),
        Some(v) => v.clone(),
    }
}

fn object(pairs: Vec<(&str, Value)>) -> Value {
    let mut map = Map::new();
    for (k, v) in pairs {
        map.insert(k.to_owned(), v);
    }
    Value::Object(map)
}

pub fn map_mailbox(r: &Value) -> Value {
    object(vec![
        ("id", col(r, "id")),
        ("accountId", col(r, "account_id")),
        ("name", col(r, "name")),
        ("path", col(r, "path")),
        ("delimiter", col(r, "delimiter")),
        ("role", col(r, "role")),
        ("totalMessages", col(r, "total_messages")),
        ("unseenCount", col(r, "unseen_count")),
        ("uidvalidity", col(r, "uidvalidity")),
        ("lastUid", col(r, "last_uid")),
        ("modseq", col(r, "modseq")),
        ("isSubscribed", not_zero(r, "is_subscribed")),
        ("serverMailboxId", col(r, "server_mailbox_id")),
        ("createdAt", col(r, "created_at")),
        ("updatedAt", col(r, "updated_at")),
    ])
}

pub fn map_account(r: &Value) -> Value {
    object(vec![
        ("id", col(r, "id")),
        ("email", col(r, "email")),
        ("displayName", col(r, "display_name")),
        ("provider", col(r, "provider")),
        ("authMethod", json!(if r.get("auth_method").and_then(Value::as_str) == Some("oauth2") { "o_auth2" } else { "password" })),
        ("isActive", not_zero(r, "is_active")),
        ("authStatus", or(r, "auth_status", "ok")),
        ("createdAt", col(r, "created_at")),
        ("updatedAt", col(r, "updated_at")),
    ])
}

pub fn map_contact(r: &Value) -> Value {
    object(vec![
        ("id", col(r, "id")),
        ("accountId", col(r, "account_id")),
        ("email", col(r, "email")),
        ("name", col(r, "name")),
        ("frequency", col(r, "frequency")),
        ("lastSeen", col(r, "last_seen")),
        ("origin", col(r, "origin")),
        ("isBlocked", not_zero(r, "is_blocked")),
        ("createdAt", col(r, "created_at")),
    ])
}

pub fn map_message(r: &Value) -> Value {
    object(vec![
        ("id", col(r, "id")),
        ("accountId", col(r, "account_id")),
        ("threadId", col(r, "thread_id")),
        ("messageId", col(r, "message_id")),
        ("inReplyTo", col(r, "in_reply_to")),
        ("references", col(r, "references")),
        ("subject", col(r, "subject")),
        ("fromAddress", col(r, "from_address")),
        ("fromName", col(r, "from_name")),
        ("toAddresses", col(r, "to_addresses")),
        ("ccAddresses", col(r, "cc_addresses")),
        ("bccAddresses", col(r, "bcc_addresses")),
        ("replyTo", col(r, "reply_to")),
        ("date", col(r, "date")),
        ("snippet", col(r, "snippet")),
        ("hasAttachments", not_zero(r, "has_attachments")),
        ("bodyFetched", not_zero(r, "body_fetched")),
        ("isSeen", not_zero(r, "is_seen")),
        ("headerHash", col(r, "header_hash")),
        ("rawSize", col(r, "raw_size")),
        ("gmailMessageId", col(r, "gmail_message_id")),
        ("gmailThreadId", col(r, "gmail_thread_id")),
        ("createdAt", col(r, "created_at")),
        ("updatedAt", col(r, "updated_at")),
        ("category", col(r, "category")),
        ("categorySource", col(r, "category_source")),
    ])
}

pub fn map_thread(r: &Value) -> Value {
    object(vec![
        ("id", col(r, "id")),
        ("accountId", col(r, "account_id")),
        ("gmailThreadId", col(r, "gmail_thread_id")),
        ("subject", col(r, "subject")),
        ("messageCount", col(r, "message_count")),
        ("latestDate", or(r, "latest_date", "")),
        ("normalizedSubject", col(r, "normalized_subject")),
        ("createdAt", col(r, "created_at")),
        ("updatedAt", col(r, "updated_at")),
    ])
}

pub fn map_thread_summary(r: &Value) -> Value {
    object(vec![
        ("id", col(r, "thread_id")),
        ("mailboxId", col(r, "mailbox_id")),
        ("msgCount", col(r, "msg_count")),
        ("latestDate", or(r, "latest_date", "")),
        ("snippet", col(r, "snippet")),
        ("hasUnread", not_zero(r, "has_unread")),
        ("isFlagged", not_zero(r, "is_flagged")),
        ("fromName", col(r, "from_name")),
        ("fromAddress", col(r, "from_address")),
        ("subject", or(r, "subject", "")),
        ("snippetStale", not_zero(r, "snippet_stale")),
        ("hasAttachments", not_zero(r, "has_attachments")),
    ])
}

pub fn map_attachment(r: &Value) -> Value {
    object(vec![
        ("id", col(r, "id")),
        ("messageId", col(r, "message_id")),
        ("filename", col(r, "filename")),
        ("mimeType", col(r, "mime_type")),
        ("size", col(r, "size")),
        ("contentId", col(r, "content_id")),
        ("isInline", not_zero(r, "is_inline")),
        ("blobSha256", col(r, "blob_sha256")),
        ("createdAt", col(r, "created_at")),
    ])
}

pub fn map_mime_attachment_part(r: &Value) -> Value {
    let pinned = r.get("offline_pinned");
    object(vec![
        ("partSpec", col(r, "part_spec")),
        ("filename", col(r, "filename")),
        ("mimeType", col(r, "media_type")),
        ("contentId", col(r, "content_id")),
        ("size", col(r, "octets")),
        ("isInline", not_zero(r, "is_inline")),
        ("downloaded", Value::Bool(not_null(r, "downloaded_blob_sha256") && not_null(r, "attachment_id"))),
        ("attachmentId", col(r, "attachment_id")),
        ("offlinePinned", Value::Bool(not_null(r, "offline_pinned") && pinned.and_then(Value::as_f64) != Some(0.0))),
    ])
}

pub fn map_draft(r: &Value) -> Value {
    object(vec![
        ("id", col(r, "id")),
        ("accountId", col(r, "account_id")),
        ("identityId", col(r, "identity_id")),
        ("inReplyToMessageId", col(r, "in_reply_to_message_id")),
        ("subject", col(r, "subject")),
        ("toAddresses", col(r, "to_addresses")),
        ("ccAddresses", col(r, "cc_addresses")),
        ("bccAddresses", col(r, "bcc_addresses")),
        ("bodyText", col(r, "body_text")),
        ("bodyHtml", col(r, "body_html")),
        ("isReply", not_zero(r, "is_reply")),
        ("isForward", not_zero(r, "is_forward")),
        ("imapUid", col(r, "imap_uid")),
        ("imapMailboxId", col(r, "imap_mailbox_id")),
        ("createdAt", col(r, "created_at")),
        ("updatedAt", col(r, "updated_at")),
    ])
}

pub fn map_tag(r: &Value) -> Value {
    object(vec![
        ("id", col(r, "id")),
        ("accountId", col(r, "account_id")),
        ("name", col(r, "name")),
        ("color", col(r, "color")),
        ("createdAt", col(r, "created_at")),
    ])
}

/// `{ messageId: r.message_id, ...mapTag(r) }`.
pub fn map_message_tag(r: &Value) -> Value {
    let mut out = Map::new();
    out.insert("messageId".into(), col(r, "message_id"));
    if let Value::Object(tag) = map_tag(r) {
        out.extend(tag);
    }
    Value::Object(out)
}

pub fn map_email_view(r: &Value) -> Value {
    object(vec![
        ("id", col(r, "id")),
        ("name", col(r, "name")),
        ("filterJson", col(r, "filter_json")),
        ("sortJson", col(r, "sort_json")),
        ("createdAt", col(r, "created_at")),
        ("updatedAt", col(r, "updated_at")),
    ])
}

/// `sqlTagsForMessages(n)`.
pub fn sql_tags_for_messages(n: usize) -> String {
    let ph = vec!["?"; n].join(",");
    format!(
        "SELECT mt.message_id, t.id, t.account_id, t.name, t.color, t.created_at FROM message_tag mt JOIN tag t ON t.id = mt.tag_id WHERE mt.message_id IN ({ph}) ORDER BY t.name"
    )
}

/// `sqlListThreadsKeyset(hasCategory, hasCursor)`, ordered by arrival where the
/// date is impossible (`arrived::thread_date`); the key comes as `sort_date`.
pub fn sql_list_threads_keyset(has_category: bool, has_cursor: bool) -> String {
    use crate::sql::*;
    let text = match (has_category, has_cursor) {
        (false, false) => SQL_THREADS_KEYSET_PLAIN,
        (true, false) => SQL_THREADS_KEYSET_CATEGORY,
        (false, true) => SQL_THREADS_KEYSET_CURSOR,
        (true, true) => SQL_THREADS_KEYSET_CATEGORY_CURSOR,
    };
    let key = crate::arrived::thread_date();
    text.replace("COALESCE(tm.latest_date, '')", &key).replacen(" FROM thread_mailbox tm ", &format!(", {key} AS sort_date FROM thread_mailbox tm "), 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tag_sql_matches_the_generated_text() {
        assert_eq!(sql_tags_for_messages(1), crate::sql::SQL_TAGS_FOR_MESSAGES_1);
    }
}
