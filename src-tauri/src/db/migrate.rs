use rusqlite::{Connection, OptionalExtension};

use crate::errors::{AppError, Result};

const SCHEMA_SQL: &str = include_str!("../../../sqlite-schema.sql");
const EXPECTED_SCHEMA_VERSION: i64 = 2;

pub(super) fn initialize_connection(connection: &Connection) -> Result<()> {
    connection
        .execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA busy_timeout = 5000;",
        )
        .map_err(|error| AppError::Database(format!("Enable foreign_keys failed: {error}")))?;

    ensure_supported_schema(connection)?;

    connection
        .execute_batch(SCHEMA_SQL)
        .map_err(|error| AppError::Database(format!("Initialize sqlite schema failed: {error}")))?;

    ensure_schema_version(connection)?;
    drop_legacy_connection_configs_table(connection)?;
    migrate_vnc_trust_schema(connection)?;
    migrate_vnc_custom_ca_schema(connection)?;
    migrate_ssh_known_hosts_schema(connection)?;
    ensure_supported_secrets_store_algorithms(connection)?;
    Ok(())
}

fn ensure_supported_schema(connection: &Connection) -> Result<()> {
    let has_schema_meta = connection
        .query_row(
            "SELECT 1
             FROM sqlite_master
             WHERE type = 'table' AND name = 'schema_meta'
             LIMIT 1",
            [],
            |row| row.get::<_, i64>(0),
        )
        .optional()
        .map_err(|error| AppError::Database(format!("Read schema_meta presence failed: {error}")))?;

    if has_schema_meta.is_some() {
        return Ok(());
    }

    let has_existing_tables = connection
        .query_row(
            "SELECT 1
             FROM sqlite_master
             WHERE type = 'table'
               AND name NOT LIKE 'sqlite_%'
             LIMIT 1",
            [],
            |row| row.get::<_, i64>(0),
        )
        .optional()
        .map_err(|error| AppError::Database(format!("Read sqlite table inventory failed: {error}")))?;

    if has_existing_tables.is_some() {
        return Err(AppError::Database(
            "Unsupported sqlite schema detected. This build requires a fresh schema_version=2 database and will not migrate older databases.".to_string(),
        ));
    }

    Ok(())
}

fn ensure_schema_version(connection: &Connection) -> Result<()> {
    let schema_version = connection
        .query_row(
            "SELECT schema_version
             FROM schema_meta
             WHERE schema_id = 1",
            [],
            |row| row.get::<_, i64>(0),
        )
        .optional()
        .map_err(|error| AppError::Database(format!("Read schema version failed: {error}")))?;

    match schema_version {
        Some(EXPECTED_SCHEMA_VERSION) => Ok(()),
        Some(other) => Err(AppError::Database(format!(
            "Unsupported sqlite schema version `{other}` detected. This build requires schema_version={EXPECTED_SCHEMA_VERSION}."
        ))),
        None => Err(AppError::Database(format!(
            "schema_meta row is missing. This build requires schema_version={EXPECTED_SCHEMA_VERSION}."
        ))),
    }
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

#[cfg(test)]
mod tests {
    use rusqlite::Connection;

    use super::{initialize_connection, EXPECTED_SCHEMA_VERSION};

    #[test]
    fn fresh_database_is_initialized_with_expected_schema_version() {
        let connection = Connection::open_in_memory().expect("open in-memory sqlite");

        initialize_connection(&connection).expect("initialize fresh schema");

        let version = connection
            .query_row(
                "SELECT schema_version FROM schema_meta WHERE schema_id = 1",
                [],
                |row| row.get::<_, i64>(0),
            )
            .expect("read schema version");
        assert_eq!(version, EXPECTED_SCHEMA_VERSION);
    }

    #[test]
    fn existing_database_without_schema_meta_is_rejected() {
        let connection = Connection::open_in_memory().expect("open in-memory sqlite");
        connection
            .execute_batch(
                "CREATE TABLE connection_nodes (
                    id TEXT PRIMARY KEY,
                    kind TEXT NOT NULL
                );",
            )
            .expect("seed legacy schema");

        let error = initialize_connection(&connection)
            .expect_err("legacy schema should be rejected")
            .to_string();
        assert!(error.contains("Unsupported sqlite schema detected"));
    }
}
