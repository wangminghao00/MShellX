use rusqlite::{Connection, OptionalExtension};

use crate::errors::{AppError, Result};

const SCHEMA_SQL: &str = include_str!("../../../sqlite-schema.sql");

pub(super) fn initialize_connection(connection: &Connection) -> Result<()> {
    connection
        .execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA busy_timeout = 5000;",
        )
        .map_err(|error| AppError::Database(format!("Enable foreign_keys failed: {error}")))?;

    connection
        .execute_batch(SCHEMA_SQL)
        .map_err(|error| AppError::Database(format!("Initialize sqlite schema failed: {error}")))?;

    drop_legacy_connection_configs_table(connection)?;
    migrate_vnc_trust_schema(connection)?;
    migrate_vnc_custom_ca_schema(connection)?;
    migrate_ssh_known_hosts_schema(connection)?;
    ensure_supported_secrets_store_algorithms(connection)?;
    Ok(())
}

fn drop_legacy_connection_configs_table(connection: &Connection) -> Result<()> {
    connection
        .execute_batch("DROP TABLE IF EXISTS connection_configs;")
        .map_err(|error| {
            AppError::Database(format!(
                "Drop legacy connection_configs table failed: {error}"
            ))
        })?;
    Ok(())
}

fn migrate_ssh_known_hosts_schema(connection: &Connection) -> Result<()> {
    let table_sql = connection
        .query_row(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ssh_known_hosts'",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| {
            AppError::Database(format!("Read ssh_known_hosts schema failed: {error}"))
        })?;

    if table_sql.is_some() {
        return Ok(());
    }

    connection
        .execute_batch(
            r#"
            CREATE TABLE ssh_known_hosts (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              host TEXT NOT NULL,
              port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
              key_type TEXT NOT NULL,
              fingerprint_sha256 TEXT NOT NULL,
              added_at INTEGER NOT NULL,
              last_used_at INTEGER NOT NULL,
              UNIQUE(host, port, key_type, fingerprint_sha256)
            );
            "#,
        )
        .map_err(|error| {
            AppError::Database(format!("Initialize ssh_known_hosts schema failed: {error}"))
        })?;
    Ok(())
}

fn ensure_supported_secrets_store_algorithms(connection: &Connection) -> Result<()> {
    let unsupported = connection
        .query_row(
            "SELECT algorithm
             FROM secrets_store
             WHERE TRIM(algorithm) <> '' AND algorithm <> 'plaintext'
             LIMIT 1",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| {
            AppError::Database(format!(
                "Read secrets_store algorithm state failed: {error}"
            ))
        })?;

    if let Some(algorithm) = unsupported {
        return Err(AppError::Database(format!(
            "Unsupported secrets_store algorithm `{algorithm}` detected. Export connections with the previous version and import them again after upgrading."
        )));
    }

    Ok(())
}

fn migrate_vnc_trust_schema(connection: &Connection) -> Result<()> {
    connection
        .execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS vnc_trust_store (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              host TEXT NOT NULL,
              port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
              server_name TEXT NOT NULL DEFAULT '',
              fingerprint_sha256 TEXT NOT NULL,
              approved_at INTEGER NOT NULL,
              last_used_at INTEGER NOT NULL,
              UNIQUE(host, port, server_name, fingerprint_sha256)
            );
            "#,
        )
        .map_err(|error| {
            AppError::Database(format!("Initialize VNC trust schema failed: {error}"))
        })?;
    Ok(())
}

fn migrate_vnc_custom_ca_schema(connection: &Connection) -> Result<()> {
    connection
        .execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS vnc_custom_ca_store (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              display_name TEXT NOT NULL DEFAULT '',
              fingerprint_sha256 TEXT NOT NULL,
              certificate_der BLOB NOT NULL,
              added_at INTEGER NOT NULL,
              UNIQUE(fingerprint_sha256)
            );
            "#,
        )
        .map_err(|error| {
            AppError::Database(format!("Initialize VNC custom CA schema failed: {error}"))
        })?;
    Ok(())
}
