use rusqlite::params;

use crate::ai::models::{ChatMessageDto, ChatThreadDto, ThreadDetailDto};
use crate::db;
use crate::errors::{AppError, Result};
use crate::utils::{generate_id, unix_timestamp_ms};

use super::{value_from_str, value_to_string};

pub fn list_threads() -> Result<Vec<ChatThreadDto>> {
    db::query_list(
        "SELECT thread_id, title, created_at, updated_at
         FROM ai_chat_threads
         ORDER BY updated_at DESC, created_at DESC",
        [],
        |row| {
            Ok(ChatThreadDto {
                id: row.get(0)?,
                title: row.get(1)?,
                created_at: row.get(2)?,
                updated_at: row.get(3)?,
            })
        },
    )
}

pub fn get_thread(thread_id: &str) -> Result<Option<ChatThreadDto>> {
    db::query_optional(
        "SELECT thread_id, title, created_at, updated_at
         FROM ai_chat_threads
         WHERE thread_id = ?1",
        params![thread_id],
        |row| {
            Ok(ChatThreadDto {
                id: row.get(0)?,
                title: row.get(1)?,
                created_at: row.get(2)?,
                updated_at: row.get(3)?,
            })
        },
    )
}

pub fn ensure_thread(thread_id: Option<&str>, seed_message: &str) -> Result<ChatThreadDto> {
    match thread_id {
        Some(value) => get_thread(value)?
            .ok_or_else(|| AppError::Other(format!("Unknown AI thread `{value}`"))),
        None => {
            let now = unix_timestamp_ms() as i64;
            let thread = ChatThreadDto {
                id: generate_id(),
                title: build_thread_title(seed_message),
                created_at: now,
                updated_at: now,
            };
            upsert_thread(&thread)?;
            Ok(thread)
        }
    }
}

pub fn upsert_thread(thread: &ChatThreadDto) -> Result<()> {
    db::execute(
        "INSERT INTO ai_chat_threads (thread_id, title, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(thread_id) DO UPDATE SET
           title = excluded.title,
           updated_at = excluded.updated_at",
        params![
            thread.id,
            thread.title,
            thread.created_at,
            thread.updated_at
        ],
    )?;
    Ok(())
}

pub fn touch_thread(thread_id: &str, fallback_title: Option<&str>) -> Result<()> {
    let now = unix_timestamp_ms() as i64;
    db::execute(
        "UPDATE ai_chat_threads
         SET title = CASE
               WHEN trim(title) = '' AND ?2 IS NOT NULL THEN ?2
               ELSE title
             END,
             updated_at = ?3
         WHERE thread_id = ?1",
        params![thread_id, fallback_title, now],
    )?;
    Ok(())
}

pub fn list_messages(thread_id: &str) -> Result<Vec<ChatMessageDto>> {
    db::query_list(
        "SELECT message_id, thread_id, run_id, role, content, status, context_json, created_at
         FROM ai_chat_messages
         WHERE thread_id = ?1
         ORDER BY created_at ASC, message_id ASC",
        params![thread_id],
        map_message,
    )
}

pub fn get_message(message_id: &str) -> Result<Option<ChatMessageDto>> {
    db::query_optional(
        "SELECT message_id, thread_id, run_id, role, content, status, context_json, created_at
         FROM ai_chat_messages
         WHERE message_id = ?1",
        params![message_id],
        map_message,
    )
}

pub fn upsert_message(message: &ChatMessageDto) -> Result<()> {
    db::execute(
        "INSERT INTO ai_chat_messages (
           message_id, thread_id, run_id, role, content, status, context_json, created_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(message_id) DO UPDATE SET
           thread_id = excluded.thread_id,
           run_id = excluded.run_id,
           role = excluded.role,
           content = excluded.content,
           status = excluded.status,
           context_json = excluded.context_json",
        params![
            message.id,
            message.thread_id,
            message.run_id,
            message.role,
            message.content,
            message.status,
            value_to_string(&message.context, "chat_message.context")?,
            message.created_at,
        ],
    )?;
    Ok(())
}

pub fn latest_user_message_by_run(run_id: &str) -> Result<Option<ChatMessageDto>> {
    db::query_optional(
        "SELECT message_id, thread_id, run_id, role, content, status, context_json, created_at
         FROM ai_chat_messages
         WHERE run_id = ?1 AND role = 'user'
         ORDER BY created_at DESC
         LIMIT 1",
        params![run_id],
        map_message,
    )
}

pub fn get_thread_detail(thread_id: &str) -> Result<Option<ThreadDetailDto>> {
    let Some(thread) = get_thread(thread_id)? else {
        return Ok(None);
    };
    Ok(Some(ThreadDetailDto {
        thread,
        messages: list_messages(thread_id)?,
        runs: crate::ai::repo::run_repo::list_runs(thread_id)?,
    }))
}

fn map_message(row: &rusqlite::Row<'_>) -> rusqlite::Result<ChatMessageDto> {
    Ok(ChatMessageDto {
        id: row.get(0)?,
        thread_id: row.get(1)?,
        run_id: row.get(2)?,
        role: row.get(3)?,
        content: row.get(4)?,
        status: row.get(5)?,
        context: value_from_str(&row.get::<_, String>(6)?, "ai_chat_messages.context_json")
            .map_err(to_sql_error)?,
        created_at: row.get(7)?,
    })
}

fn build_thread_title(seed_message: &str) -> String {
    let trimmed = seed_message.trim();
    if trimmed.is_empty() {
        return "New chat".to_string();
    }
    let title = trimmed.chars().take(48).collect::<String>();
    if trimmed.chars().count() > 48 {
        format!("{title}...")
    } else {
        title
    }
}

fn to_sql_error(error: AppError) -> rusqlite::Error {
    rusqlite::Error::ToSqlConversionFailure(Box::new(error))
}
