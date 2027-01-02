//! `@rightplace/email` methods in Rust (profile `portable-wasm-v1`).
//!
//! A port of the Node sidecar methods in `../src/methods/` (`host-ops.ts`,
//! `db.ts`, `getResourceContext.ts`, `knowledge-provider.ts`, `health.ts`).
//! Every `ctx.invoke(cmd, args)` of the sidecar goes through the `core.invoke`
//! command bridge (desktop-design.md section 23.1) with the same args; the
//! commands are declared in `applet.json` `portable.commands`. The SQL text
//! (`sql.rs`) is the TypeScript's, and the mappers reproduce the same shapes
//! (rule 28 carve-out: the email generalization keeps SQL composition in the
//! Applet, the store stays in Rust).
//!
//! `defineMethod` parsed params and results with Zod; `schema.rs` repeats
//! that shaping (undeclared keys dropped, `.default(...)` filled) from the
//! manifest schemas the codegen wrote from the same Zod objects.

mod accounts;
mod answer;
mod approval;
mod arrived;
mod db;
mod find;
mod compose;
mod js;
mod read;
mod schema;
mod scope;
mod sql;
mod table;
mod triage;

use js::{base64_decode, base64url_encode, js_number, to_js_string, truthy};
use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Map, Value};
use db::{CONTACTS_DEFAULT_LIMIT, MESSAGES_DEFAULT_LIMIT, SEARCH_DEFAULT_LIMIT, THREADS_DEFAULT_LIMIT};
use sql::*;

const APPLET_ID: &str = "@rightplace/email";

type R = Result<Value, MethodError>;

/// Each verb runs its body with the params and result shaped as Zod did.
macro_rules! email_methods {
    ($($verb:ident => $body:path),* $(,)?) => {
        $(
            #[allow(non_snake_case)]
            fn $verb(ctx: &Ctx, params: Value) -> R {
                let verb = stringify!($verb);
                let params = scope::scope(ctx, verb, schema::params(verb, params))?;
                let result = $body(ctx, params)?;
                Ok(schema::result(verb, result))
            }
        )*
        rp_applet_guest::methods! { $($verb => $verb),* }
    };
}

// `move` is a Rust keyword, so `methods!` cannot name it; its export is
// written out as the macro would write it.
pub fn move_verb(ctx: &Ctx, params: Value) -> R {
    let params = scope::scope(ctx, "move", schema::params("move", params))?;
    let result = move_body(ctx, params)?;
    Ok(schema::result("move", result))
}

#[cfg(target_arch = "wasm32")]
mod move_export {
    /// # Safety
    /// Called by the host with a range from `rp_alloc`.
    #[export_name = "rp_method_move"]
    pub unsafe extern "C" fn call(ptr: i32, len: i32) -> i64 {
        let input = rp_applet_guest::__take(ptr, len);
        rp_applet_guest::__pack(rp_applet_guest::run(super::move_verb, &input))
    }
}

/// The handler of `verb`, `move` included (native tests).
#[cfg(test)]
fn handler(verb: &str) -> Option<rp_applet_guest::Handler> {
    if verb == "move" {
        return Some(move_verb);
    }
    RP_METHODS.iter().find(|(v, _)| *v == verb).map(|(_, h)| *h)
}

email_methods! {
    extractKnowledge => extract_knowledge,
    health => health_body,
    getResourceContext => get_resource_context,
    list => list_body,
    get => get_body_message,
    send => send_body,
    openCompose => open_compose,
    sync => sync_body,
    getOverview => get_overview,
    getTimeseries => get_timeseries,
    listAccounts => list_accounts,
    listDeviceAccounts => list_device_accounts,
    listMailboxes => list_mailboxes,
    listMessages => list_messages,
    getBody => get_message_body,
    syncMailbox => sync_mailbox,
    syncStatus => sync_status,
    repairSync => repair_sync,
    setFlags => set_flags,
    setCategory => set_category,
    setOfflineCachePin => set_offline_cache_pin,
    createTag => create_tag,
    tagMessages => tag_messages,
    untagMessages => untag_messages,
    deleteTag => delete_tag,
    checkApproval => approval::check,
    tagsForMessages => tags_for_messages,
    listTags => list_tags,
    search => search_accounts,
    answerSearch => answer::answer_search,
    searchServer => search_server_accounts,
    findNewMail => arrived::find_new_mail,
    findMail => find::find_mail,
    readMessages => read::read_messages,
    readAttachment => read::read_attachment,
    prepareDraft => compose::prepare_draft,
    sendDraft => compose::send_draft,
    listWaiting => triage::list_waiting,
    listSenders => triage::list_senders,
    tidyMail => triage::tidy_mail,
    getAttachments => get_attachments,
    listAttachmentParts => list_attachment_parts,
    saveDraft => save_draft,
    listContacts => list_contacts,
    fetchBody => fetch_body,
    fetchAttachment => fetch_attachment,
    getThread => get_thread,
    listTable => table::list_table,
    listTableColumns => table::list_columns,
    saveTableColumn => table::save_column,
    deleteTableColumn => table::delete_column,
    setTableValue => table::set_value,
    getSender => table::get_sender,
    listDrafts => list_drafts,
    listViews => list_views,
    deleteDraft => delete_draft,
    deleteMessages => delete_messages,
    addAccount => page_add_account,
    updateAccount => page_update_account,
    removeAccount => page_remove_account,
    listSyncedAccounts => accounts::list_synced,
    publishAccounts => accounts::publish,
    updateSyncedAccount => accounts::update_synced,
    setAccountListed => accounts::set_listed,
    accountRemovalFacts => accounts::removal_facts,
    connectGoogle => page_connect_google,
    testConnection => page_test_connection,
    testConnectionRaw => page_test_connection_raw,
    connProfiles => page_conn_profiles,
    startServices => page_start_services,
    stopSync => page_stop_sync,
    syncMailboxList => page_sync_mailbox_list,
    setViewActive => page_set_view_active,
    setSyncPaused => page_set_sync_paused,
    archiveMessages => page_archive_messages,
    searchAdvanced => search_advanced_accounts,
    saveAttachment => page_save_attachment,
    stageAttachmentsForDrag => page_stage_attachments_for_drag,
    addDraftAttachment => page_add_draft_attachment,
    removeDraftAttachment => page_remove_draft_attachment,
    listSignatures => page_list_signatures,
    accountSignatures => page_account_signatures,
    createSignature => page_create_signature,
    updateSignature => page_update_signature,
    deleteSignature => page_delete_signature,
    assignSignature => page_assign_signature,
    saveView => page_save_view,
    deleteView => page_delete_view,
}

/// The email command `cmd` as its `mail.<verb>` op row (owner decision
/// 2026-12-11: Email is a developer-key Applet with no command bridge). The
/// arguments are the command's own, unchanged.
pub(crate) fn invoke(ctx: &Ctx, cmd: &str, args: Value) -> R {
    let verb = mail_verb(cmd).ok_or_else(|| MethodError::new(format!("{cmd} has no mail operation")))?;
    if verb == "dbQuery" {
        // Core stops a read after five seconds. A large mailbox takes 0.2 s,
        // but longer than that on a computer that is short of memory.
        let ask = || -> R { ctx.op("mail.dbQuery", args.clone()).map_err(Into::into) };
        let stopped = |answer: &R| matches!(answer, Err(e) if e.message.contains("interrupted"));
        let mut answer = ask();
        if stopped(&answer) {
            answer = ask();
        }
        if stopped(&answer) {
            return Err(MethodError::coded(
                "EMAIL_COMPUTER_BUSY",
                "The computer is too busy to look through all mail in time. Nothing is wrong with the mail: ask again, for one `accountId` or a shorter time (`after`).",
            ));
        }
        return answer;
    }
    if verb != "serverSearch" {
        return Ok(ctx.op(&format!("mail.{verb}"), args)?);
    }
    // A search stores what it found. At the moment a new mail comes in, the
    // sync writes too, and RightPlace up to 1.0.0-rc.21 refuses the second one.
    let mut left = 3;
    loop {
        let answer: R = ctx.op("mail.serverSearch", args.clone()).map_err(Into::into);
        left -= 1;
        match answer {
            Err(e) if left > 0 && e.message.contains("database is locked") => (0..5).for_each(|_| rp_applet_guest::sleep_ms(100)),
            answer => return answer,
        }
    }
}

/// The `mail.*` verb of each email command the methods use.
pub(crate) fn mail_verb(cmd: &str) -> Option<&'static str> {
    Some(match cmd {
        "email_db_query" => "dbQuery",
        "email_db_exec" => "dbExec",
        "email_blob_get" => "blobGet",
        "cmd_email_extract_knowledge" => "extractKnowledge",
        "email_send" => "send",
        "email_start_sync" => "startSync",
        "email_get_overview" => "overview",
        "email_get_timeseries" => "timeseries",
        "email_sync_mailbox" => "syncMailbox",
        "email_sync_status" => "syncStatus",
        "email_sync_control" => "syncControl",
        "email_set_flags" => "setFlags",
        "email_move_messages" => "moveMessages",
        "email_server_search" => "serverSearch",
        "email_set_offline_cache_pin" => "setOfflineCachePin",
        "email_save_draft" => "saveDraft",
        "email_fetch_body" => "fetchBody",
        "email_fetch_mime_attachment" => "fetchAttachment",
        "email_delete_draft" => "deleteDraft",
        "email_delete_messages" => "deleteMessages",
        _ => return None,
    })
}

fn applet(ctx: &Ctx) -> String {
    if ctx.applet_id.is_empty() {
        APPLET_ID.to_owned()
    } else {
        ctx.applet_id.clone()
    }
}

fn field(params: &Value, key: &str) -> Value {
    params.get(key).cloned().unwrap_or(Value::Null)
}

fn rows_mapped(rows: Vec<Value>, map: fn(&Value) -> Value) -> Value {
    Value::Array(rows.iter().map(map).collect())
}

fn first_mapped(rows: Vec<Value>, map: fn(&Value) -> Value) -> Value {
    rows.first().map(map).unwrap_or(Value::Null)
}

/// `params.<key> ?? fallback` for an integer param.
fn int_or(params: &Value, key: &str, fallback: i64) -> f64 {
    params.get(key).and_then(Value::as_f64).unwrap_or(fallback as f64)
}

// ── health / knowledge / resource context ─────────────────────────────────

fn health_body(ctx: &Ctx, _: Value) -> R {
    Ok(json!({ "ok": true, "appletId": applet(ctx), "pid": 0, "nodeVersion": "unknown", "serverTs": rp_applet_guest::now_ms() as i64 }))
}

/// `knowledge-provider.ts`.
fn extract_knowledge(ctx: &Ctx, request: Value) -> R {
    let id = applet(ctx);
    let bound = ctx.op("session.bindCurrent", json!({ "appletId": id, "manifestId": id }))?;
    if bound.is_null() {
        return Err(MethodError::new("Cannot destructure property 'bindingRef' of '(intermediate value)' as it is null."));
    }
    let mut args = Map::new();
    args.insert("resourceId".into(), field(&request, "resourceId"));
    args.insert("unitKey".into(), field(&request["params"], "unitKey"));
    args.insert("offset".into(), field(&request["params"], "offset"));
    if let Some(binding) = bound.get("bindingRef") {
        args.insert("bindingRef".into(), binding.clone());
    }
    invoke(ctx, "cmd_email_extract_knowledge", Value::Object(args))
}

/// `getResourceContext.ts`.
fn get_resource_context(ctx: &Ctx, params: Value) -> R {
    let resource_id = to_js_string(&field(&params, "resourceId"));
    let mut lines: Vec<String> = vec!["# Email Mailbox".into(), String::new(), format!("- **Resource:** `{resource_id}`")];

    let mut resource_name: Option<String> = None;
    let mut cfg: Option<Value> = None;
    // A failed read degrades gracefully (the TS swallowed it).
    if let Ok(row) = ctx.op("resources.get", json!({ "id": resource_id })) {
        if truthy(&row["name"]) {
            resource_name = Some(to_js_string(&row["name"]));
        }
        if truthy(&row["configJson"]) {
            // `JSON.parse(String(configJson))`; a parse failure leaves it null.
            cfg = serde_json::from_str::<Value>(&to_js_string(&row["configJson"])).ok();
        }
    }

    if let Some(name) = &resource_name {
        lines.push(format!("- **Name:** {name}"));
    }
    match cfg.as_ref().filter(|c| truthy(c)) {
        Some(cfg) => {
            let line = |label: &str, key: &str| truthy(&cfg[key]).then(|| format!("- **{label}:** {}", to_js_string(&cfg[key])));
            lines.extend(line("Protocol", "protocol"));
            lines.extend(line("Address", "emailAddress"));
            let addresses = scope::config_addresses(cfg);
            if !addresses.is_empty() {
                lines.push(format!("- **Addresses:** {}", addresses.join(", ")));
            }
            lines.extend(line("Username", "username"));
            for (label, host, port) in [("IMAP", "imapHost", "imapPort"), ("SMTP", "smtpHost", "smtpPort")] {
                if truthy(&cfg[host]) {
                    let port = if truthy(&cfg[port]) { format!(":{}", to_js_string(&cfg[port])) } else { String::new() };
                    lines.push(format!("- **{label}:** {}{port}", to_js_string(&cfg[host])));
                }
            }
            lines.extend(line("Auth", "authType"));
        }
        None => lines.push("- **Config:** _(unresolved)_".into()),
    }

    // Counts: the bridged `email.list` was never a dispatched command, so the
    // call always failed and no counts were written; it is gone.
    lines.push(String::new());
    lines.push("_Secrets are stored in the host vault and not echoed._".into());
    Ok(json!({ "markdown": format!("{}\n", lines.join("\n")) }))
}

// ── threads and messages ───────────────────────────────────────────────────

const CATEGORIES: [&str; 3] = ["person", "notification", "newsletter"];

fn positive_int(v: &Value) -> bool {
    v.as_f64().is_some_and(|f| f.fract() == 0.0 && f >= 1.0)
}

/// `decodeThreadCursor`: the Zod-checked payload, keys in schema order.
fn decode_thread_cursor(cursor: &str) -> Result<Value, MethodError> {
    let invalid = || MethodError::new("Invalid thread page cursor");
    let text = String::from_utf8_lossy(&base64_decode(cursor)).into_owned();
    let parsed: Value = serde_json::from_str(&text).map_err(|_| invalid())?;
    let Value::Object(p) = &parsed else { return Err(invalid()) };
    let category = p.get("category").ok_or_else(invalid)?;
    let category_ok = category.is_null() || category.as_str().is_some_and(|c| CATEGORIES.contains(&c));
    let ok = p.get("version").and_then(Value::as_f64) == Some(1.0)
        && p.get("mailboxId").is_some_and(positive_int)
        && category_ok
        && p.get("latestDate").is_some_and(Value::is_string)
        && p.get("threadId").is_some_and(positive_int);
    if !ok {
        return Err(invalid());
    }
    Ok(json!({ "version": p["version"], "mailboxId": p["mailboxId"], "category": category, "latestDate": p["latestDate"], "threadId": p["threadId"] }))
}

fn list_body(ctx: &Ctx, params: Value) -> R {
    let limit = int_or(&params, "limit", THREADS_DEFAULT_LIMIT);
    let cursor = match params.get("cursor").and_then(Value::as_str).filter(|c| !c.is_empty()) {
        Some(c) => Some(decode_thread_cursor(c)?),
        None => None,
    };
    let category = field(&params, "category");
    let mailbox_id = field(&params, "mailboxId");
    if let Some(cursor) = &cursor {
        if cursor["mailboxId"].as_f64() != mailbox_id.as_f64() || cursor["category"] != category {
            return Err(MethodError::new("Thread page cursor does not match this mailbox or filter"));
        }
    }
    let has_category = truthy(&category);
    let sql = db::sql_list_threads_keyset(has_category, cursor.is_some());
    let mut args = vec![mailbox_id.clone()];
    if has_category {
        args.push(category.clone());
    }
    if let Some(cursor) = &cursor {
        args.extend([cursor["latestDate"].clone(), cursor["latestDate"].clone(), cursor["threadId"].clone()]);
    }
    args.push(js_number(limit + 1.0));
    let rows = db::query(ctx, &sql, args)?;
    let has_more = rows.len() as f64 > limit;
    let take = if limit < 0.0 { 0 } else { (limit as usize).min(rows.len()) };
    let threads: Vec<Value> = rows[..take].iter().map(db::map_thread_summary).collect();
    let next_cursor = match threads.last() {
        Some(last) if has_more => {
            // The key the rows are ordered by; it differs from the shown date
            // only for an impossible one (arrived.rs).
            let key = rows[take - 1].get("sort_date").filter(|k| k.is_string()).unwrap_or(&last["latestDate"]);
            let payload = json!({ "version": 1, "mailboxId": mailbox_id, "category": category, "latestDate": key, "threadId": last["id"] });
            json!(base64url_encode(serde_json::to_string(&payload)?.as_bytes()))
        }
        _ => Value::Null,
    };
    Ok(json!({ "threads": threads, "nextCursor": next_cursor }))
}

fn get_body_message(ctx: &Ctx, params: Value) -> R {
    Ok(first_mapped(db::query(ctx, SQL_GET_MESSAGE, vec![field(&params, "messageId")])?, db::map_message))
}

fn list_messages(ctx: &Ctx, params: Value) -> R {
    let limit = js_number(int_or(&params, "limit", MESSAGES_DEFAULT_LIMIT));
    let offset = js_number(int_or(&params, "offset", 0));
    let rows = if !field(&params, "threadId").is_null() {
        db::query(ctx, SQL_LIST_MESSAGES_BY_THREAD, vec![field(&params, "threadId"), limit, offset])?
    } else {
        db::query(ctx, &arrived::sql_list_messages(), vec![field(&params, "mailboxId"), limit, offset])?
    };
    Ok(rows_mapped(rows, db::map_message))
}

/// The `{ text, html }` JSON of a fetched body blob.
fn read_body_blob(ctx: &Ctx, sha256: &Value) -> Result<(Value, Value), MethodError> {
    let blob = invoke(ctx, "email_blob_get", json!({ "sha256": sha256 }))?;
    if blob.is_null() {
        return Err(MethodError::new("Cannot read properties of null (reading 'bytesBase64')"));
    }
    let b64 = match &blob["bytesBase64"] {
        Value::Null => String::new(),
        other => to_js_string(other),
    };
    let text = String::from_utf8_lossy(&base64_decode(&b64)).into_owned();
    // `JSON.parse` of an empty body says so in V8's words; other parse
    // failures carry serde_json's text.
    let parsed: Value = serde_json::from_str(&text).map_err(|e| {
        MethodError::new(if text.trim().is_empty() { "Unexpected end of JSON input".to_owned() } else { e.to_string() })
    })?;
    if parsed.is_null() {
        return Err(MethodError::new("Cannot read properties of null (reading 'text')"));
    }
    let pick = |key: &str| parsed.get(key).filter(|v| !v.is_null()).cloned().unwrap_or(Value::Null);
    Ok((pick("text"), pick("html")))
}

fn get_message_body(ctx: &Ctx, params: Value) -> R {
    let message_id = field(&params, "messageId");
    let rows = db::query(ctx, SQL_GET_MESSAGE_BODY, vec![message_id.clone()])?;
    let Some(row) = rows.first() else { return Ok(Value::Null) };
    let mut body_text = field(row, "body_text");
    let mut body_html = field(row, "body_html");
    let sha = field(row, "body_blob_sha256");
    if truthy(&sha) {
        (body_text, body_html) = read_body_blob(ctx, &sha)?;
        // Only cached blobs participate in the local LRU; the TypeScript
        // fired this write without waiting and ignored its failure.
        let _ = db::exec(
            ctx,
            "UPDATE message_body SET last_accessed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE message_id = ?",
            vec![message_id],
        );
    }
    Ok(json!({ "messageId": field(row, "message_id"), "bodyText": body_text, "bodyHtml": body_html, "rawHeaders": field(row, "raw_headers") }))
}

fn get_thread(ctx: &Ctx, params: Value) -> R {
    Ok(first_mapped(db::query(ctx, SQL_GET_THREAD, vec![field(&params, "threadId")])?, db::map_thread))
}

/// Run a search of `verb` for the account it names, or, when it names none, for
/// every account of the Applet. An account that cannot be searched fails the
/// call: a shorter answer would read as "there is no such mail".
fn each_account(ctx: &Ctx, verb: &str, nested: Option<&str>, params: Value, newest_first: bool, body: fn(&Ctx, Value) -> R) -> R {
    let place = nested.map_or(&params, |key| &params[key]);
    let limit = place.get("limit").and_then(Value::as_u64).map(|n| n as usize);
    if !field(place, "accountId").is_null() || !field(place, "mailboxId").is_null() {
        return body(ctx, params);
    }
    let mut rows = Vec::new();
    for account in scope::bound_accounts(ctx)?.unwrap_or_default() {
        let mut one = params.clone();
        match nested {
            Some(key) => one[key]["accountId"] = json!(account),
            None => one["accountId"] = json!(account),
        }
        let found = body(ctx, scope::scope(ctx, verb, one)?).map_err(|e| MethodError { message: format!("Account {account}: {}", e.message), ..e })?;
        rows.extend(found.as_array().cloned().unwrap_or_default());
    }
    if newest_first {
        rows.sort_by(|a, b| b["date"].as_str().cmp(&a["date"].as_str()));
        rows.truncate(limit.unwrap_or(SEARCH_DEFAULT_LIMIT as usize));
    }
    Ok(Value::Array(rows))
}

fn search_accounts(ctx: &Ctx, params: Value) -> R {
    each_account(ctx, "search", None, params, false, search_body)
}

fn search_server_accounts(ctx: &Ctx, params: Value) -> R {
    each_account(ctx, "searchServer", None, params, true, search_server)
}

fn search_advanced_accounts(ctx: &Ctx, params: Value) -> R {
    each_account(ctx, "searchAdvanced", Some("filter"), params, true, search_advanced)
}

fn search_body(ctx: &Ctx, params: Value) -> R {
    let limit = js_number(int_or(&params, "limit", SEARCH_DEFAULT_LIMIT));
    let Some(query) = literal_fts_query(params.get("query").and_then(Value::as_str).unwrap_or("")) else {
        return Ok(Value::Array(Vec::new()));
    };
    let (query, account) = (Value::String(query), field(&params, "accountId"));
    let rows = if !field(&params, "mailboxId").is_null() {
        db::query(ctx, SQL_SEARCH_WITH_MAILBOX, vec![query, account, field(&params, "mailboxId"), limit])?
    } else {
        db::query(ctx, SQL_SEARCH_NO_MAILBOX, vec![query, account, limit])?
    };
    Ok(rows_mapped(rows, db::map_message))
}

/// The page's structured search, forwarded to `mail.searchAdvanced`. Its
/// `textQuery` goes into the FTS5 MATCH, so it is made literal here as
/// `search` does; a blank one is dropped (no text condition).
fn search_advanced(ctx: &Ctx, mut params: Value) -> R {
    if let Some(filter) = params.get_mut("filter").and_then(Value::as_object_mut) {
        let literal = filter.get("textQuery").and_then(Value::as_str).and_then(literal_fts_query);
        match literal {
            Some(text) => filter.insert("textQuery".into(), Value::String(text)),
            None => filter.remove("textQuery"),
        };
    }
    Ok(ctx.op("mail.searchAdvanced", without_identity(params))?)
}

/// Convert free-form input into literal FTS5 terms, as Core's
/// `store::fts::literal_fts_query` does: each whitespace-separated word is
/// quoted (embedded quotes doubled) and the words are joined with AND, so
/// punctuation such as a hyphen searches the typed text instead of being
/// parsed as a column qualifier or operator. Blank input matches nothing.
fn literal_fts_query(query: &str) -> Option<String> {
    let terms = query
        .split_whitespace()
        .map(|term| format!("\"{}\"", term.replace('"', "\"\"")))
        .collect::<Vec<_>>();
    (!terms.is_empty()).then(|| terms.join(" AND "))
}

// ── accounts, mailboxes, contacts, drafts, views, attachments ─────────────

fn list_accounts(ctx: &Ctx, _: Value) -> R {
    let rows = db::query(ctx, SQL_LIST_ACCOUNTS, vec![])?;
    // For an Email Applet: its own accounts that are connected on this device.
    let rows = match scope::bound_accounts(ctx)? {
        Some(accounts) => rows.into_iter().filter(|r| r.get("id").and_then(Value::as_i64).is_some_and(|id| accounts.contains(&id))).collect(),
        None => rows,
    };
    Ok(rows_mapped(rows, db::map_account))
}

/// Every account on this device, for the page's cleanup and its settings: the
/// addresses and connection state only, and not a tool.
fn list_device_accounts(ctx: &Ctx, _: Value) -> R {
    Ok(rows_mapped(db::query(ctx, SQL_LIST_ACCOUNTS, vec![])?, db::map_account))
}

fn list_mailboxes(ctx: &Ctx, params: Value) -> R {
    Ok(rows_mapped(db::query(ctx, SQL_LIST_MAILBOXES, vec![field(&params, "accountId")])?, db::map_mailbox))
}

fn list_contacts(ctx: &Ctx, params: Value) -> R {
    let limit = js_number(int_or(&params, "limit", CONTACTS_DEFAULT_LIMIT));
    let offset = js_number(int_or(&params, "offset", 0));
    let account = field(&params, "accountId");
    let query = field(&params, "query");
    let rows = if truthy(&query) {
        let like = json!(format!("%{}%", to_js_string(&query)));
        db::query(ctx, SQL_LIST_CONTACTS_SEARCH, vec![account, like.clone(), like, limit, offset])?
    } else {
        db::query(ctx, SQL_LIST_CONTACTS, vec![account, limit, offset])?
    };
    Ok(rows_mapped(rows, db::map_contact))
}

fn list_drafts(ctx: &Ctx, params: Value) -> R {
    Ok(rows_mapped(db::query(ctx, SQL_LIST_DRAFTS, vec![field(&params, "accountId")])?, db::map_draft))
}

fn list_views(ctx: &Ctx, _: Value) -> R {
    Ok(rows_mapped(db::query(ctx, SQL_LIST_VIEWS, vec![])?, db::map_email_view))
}

fn get_attachments(ctx: &Ctx, params: Value) -> R {
    Ok(rows_mapped(db::query(ctx, SQL_GET_ATTACHMENTS, vec![field(&params, "messageId")])?, db::map_attachment))
}

fn list_attachment_parts(ctx: &Ctx, params: Value) -> R {
    Ok(rows_mapped(db::query(ctx, SQL_LIST_ATTACHMENT_PARTS, vec![field(&params, "messageId")])?, db::map_mime_attachment_part))
}

// ── tags and categories (SQL over email_db_exec / email_db_query) ─────────

fn ids(params: &Value, key: &str) -> Vec<Value> {
    params.get(key).and_then(Value::as_array).cloned().unwrap_or_default()
}

fn placeholders(n: usize) -> String {
    vec!["?"; n].join(",")
}

fn set_category(ctx: &Ctx, params: Value) -> R {
    let input = &params["input"];
    let ids = ids(input, "messageIds");
    let sql = format!(
        "UPDATE message SET category = ?, category_source = 'user', updated_at = datetime('now') WHERE id IN ({})",
        placeholders(ids.len())
    );
    let mut args = vec![field(input, "category")];
    args.extend(ids);
    db::exec(ctx, &sql, args)?;
    Ok(Value::Null)
}

fn create_tag(ctx: &Ctx, params: Value) -> R {
    let input = &params["input"];
    let (account, name) = (field(input, "accountId"), field(input, "name"));
    db::exec(ctx, "INSERT OR IGNORE INTO tag (account_id, name, color) VALUES (?, ?, ?)", vec![account.clone(), name.clone(), field(input, "color")])?;
    Ok(first_mapped(db::query(ctx, SQL_GET_TAG_BY_NAME, vec![account, name])?, db::map_tag))
}

fn tag_messages(ctx: &Ctx, params: Value) -> R {
    let input = &params["input"];
    let ids = ids(input, "messageIds");
    let tag = field(input, "tagId");
    let values = vec!["(?, ?)"; ids.len()].join(", ");
    let flat: Vec<Value> = ids.into_iter().flat_map(|id| [id, tag.clone()]).collect();
    db::exec(ctx, &format!("INSERT OR IGNORE INTO message_tag (message_id, tag_id) VALUES {values}"), flat)?;
    Ok(Value::Null)
}

fn untag_messages(ctx: &Ctx, params: Value) -> R {
    let input = &params["input"];
    let ids = ids(input, "messageIds");
    let sql = format!("DELETE FROM message_tag WHERE tag_id = ? AND message_id IN ({})", placeholders(ids.len()));
    let mut args = vec![field(input, "tagId")];
    args.extend(ids);
    db::exec(ctx, &sql, args)?;
    Ok(Value::Null)
}

/// The tag goes from every message too; the messages stay as they are.
fn delete_tag(ctx: &Ctx, params: Value) -> R {
    let tag = field(&params["input"], "tagId");
    db::exec(ctx, "DELETE FROM message_tag WHERE tag_id = ?", vec![tag.clone()])?;
    db::exec(ctx, "DELETE FROM tag WHERE id = ?", vec![tag])?;
    Ok(Value::Null)
}

fn tags_for_messages(ctx: &Ctx, params: Value) -> R {
    let ids = ids(&params, "messageIds");
    Ok(rows_mapped(db::query(ctx, &db::sql_tags_for_messages(ids.len()), ids)?, db::map_message_tag))
}

fn list_tags(ctx: &Ctx, params: Value) -> R {
    Ok(rows_mapped(db::query(ctx, SQL_LIST_TAGS, vec![field(&params, "accountId")])?, db::map_tag))
}

// ── Rust email commands (thin shells) ─────────────────────────────────────

macro_rules! forward {
    ($($name:ident => $cmd:literal),* $(,)?) => {
        $(fn $name(ctx: &Ctx, params: Value) -> R { invoke(ctx, $cmd, params) })*
    };
}

forward! {
    send_body => "email_send",
    sync_body => "email_start_sync",
    get_overview => "email_get_overview",
    get_timeseries => "email_get_timeseries",
    sync_mailbox => "email_sync_mailbox",
    sync_status => "email_sync_status",
    set_flags => "email_set_flags",
    move_body => "email_move_messages",
    search_server => "email_server_search",
    set_offline_cache_pin => "email_set_offline_cache_pin",
    save_draft => "email_save_draft",
    fetch_body => "email_fetch_body",
    delete_draft => "email_delete_draft",
    delete_messages => "email_delete_messages",
}

/// The Email Applet page's own calls (it is in the lowest class and reaches
/// Core only through its methods): each is one `mail.*` op row, with the
/// command's own arguments.
/// The page's call carries the selection (`resourceId`, as every caller sends
/// it); the op takes its identity from the invocation, and refuses a
/// `resourceId` the invocation does not hold. A page method forwards only the
/// command's own arguments.
fn without_identity(mut params: Value) -> Value {
    if let Some(object) = params.as_object_mut() {
        for key in ["resourceId", "appletId", "manifestId"] {
            object.remove(key);
        }
    }
    params
}

macro_rules! page_ops {
    ($($name:ident => $verb:literal),* $(,)?) => {
        $(fn $name(ctx: &Ctx, params: Value) -> R { Ok(ctx.op(concat!("mail.", $verb), without_identity(params))?) })*
    };
}

page_ops! {
    page_add_account => "addAccount",
    page_update_account => "updateAccount",
    page_remove_account => "removeAccount",
    page_connect_google => "connectGoogle",
    page_test_connection => "testConnection",
    page_test_connection_raw => "testConnectionRaw",
    page_conn_profiles => "connProfiles",
    page_start_services => "startServices",
    page_stop_sync => "stopSync",
    page_sync_mailbox_list => "syncMailboxList",
    page_set_view_active => "setViewActive",
    page_set_sync_paused => "setSyncPaused",
    page_archive_messages => "archiveMessages",
    page_save_attachment => "saveAttachment",
    page_stage_attachments_for_drag => "stageAttachmentsForDrag",
    page_add_draft_attachment => "addDraftAttachment",
    page_remove_draft_attachment => "removeDraftAttachment",
    page_list_signatures => "listSignatures",
    page_account_signatures => "accountSignatures",
    page_create_signature => "createSignature",
    page_update_signature => "updateSignature",
    page_delete_signature => "deleteSignature",
    page_assign_signature => "assignSignature",
    page_save_view => "saveView",
    page_delete_view => "deleteView",
}

/// Compose in the Email Applet of an account (owner decision D1 = A,
/// 2026-12-11: the desktop compose window is retired). Finds the Email
/// Resource that lists the account's address, announces the request on the
/// Applet's own event `@rightplace/email.compose`, and returns the Resource,
/// so the caller opens its tab; an open Email page opens its composer.
fn open_compose(ctx: &Ctx, params: Value) -> R {
    let mode = params.get("mode").filter(|v| !v.is_null()).cloned().unwrap_or(json!("new"));
    let account = field(&params, "accountId");
    let rows = db::query(ctx, "SELECT email FROM account WHERE id = ?", vec![account.clone()])?;
    let address = rows.first().and_then(|r| r.get("email")).and_then(Value::as_str).map(|a| a.trim().to_lowercase());
    let address = address.ok_or_else(|| MethodError::coded("not_found", "No email account with this id"))?;
    let mut resource_id = Value::Null;
    if let Ok(Value::Array(list)) = ctx.op("resources.listByType", json!({ "resourceType": "email" })) {
        for item in list {
            let id = field(&item, "id");
            let Ok(row) = ctx.op("resources.get", json!({ "id": id })) else { continue };
            let config: Value = row.get("configJson").and_then(Value::as_str).and_then(|c| serde_json::from_str(c).ok()).unwrap_or(Value::Null);
            if scope::config_addresses(&config).contains(&address) {
                resource_id = id;
                break;
            }
        }
    }
    if resource_id.is_null() {
        return Err(MethodError::coded("not_found", "No Email Applet holds this account"));
    }
    let request = json!({ "resourceId": resource_id, "mode": mode, "replyToId": field(&params, "replyToId") });
    ctx.op("eventEmit", json!({ "name": "@rightplace/email.compose", "payload": request }))?;
    Ok(request)
}

fn repair_sync(ctx: &Ctx, params: Value) -> R {
    invoke(ctx, "email_sync_control", json!({ "op": "retryFailed", "accountId": field(&params, "accountId") }))
}

fn fetch_attachment(ctx: &Ctx, params: Value) -> R {
    let zero = |key: &str| params.get(key).filter(|v| !v.is_null()).cloned().unwrap_or(json!(0));
    invoke(
        ctx,
        "email_fetch_mime_attachment",
        json!({ "messageId": field(&params, "messageId"), "partSpec": field(&params, "partSpec"), "mailboxId": zero("mailboxId"), "uid": zero("uid") }),
    )
}

#[cfg(test)]
mod tests;

#[cfg(test)]
mod table_tests;

#[cfg(test)]
mod accounts_tests;

#[cfg(test)]
mod answer_tests;

#[cfg(test)]
mod arrived_tests;

#[cfg(test)]
mod work_tests;
