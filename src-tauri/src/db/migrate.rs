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

    migrate_scheduler_schema(connection)?;
    migrate_connection_schema(connection)?;
    migrate_serial_port_range_schema(connection)?;
    connection
        .execute_batch(SCHEMA_SQL)
        .map_err(|error| AppError::Database(format!("Initialize sqlite schema failed: {error}")))?;
    migrate_profile_transport_policy_v3_columns(connection)?;
    migrate_profile_tunnel_policy_schema(connection)?;
    migrate_scheduler_task_steps_scope_schema(connection)?;

    drop_legacy_connection_configs_table(connection)?;
    migrate_vnc_trust_schema(connection)?;
    migrate_vnc_custom_ca_schema(connection)?;
    migrate_ssh_known_hosts_schema(connection)?;
    ensure_supported_secrets_store_algorithms(connection)?;
    Ok(())
}

fn migrate_connection_schema(connection: &Connection) -> Result<()> {
    let columns = table_columns(connection, "connection_nodes")?;
    if columns.is_empty() {
        return Ok(());
    }

    let required = [
        "id",
        "kind",
        "parent_id",
        "name",
        "sort_order",
        "created_at",
        "updated_at",
    ];
    if required
        .iter()
        .all(|column| columns.iter().any(|item| item == column))
    {
        return Ok(());
    }

    log::info!(
        "Resetting legacy connection schema because connection_nodes columns are incompatible"
    );
    connection
        .execute_batch(
            "PRAGMA foreign_keys = OFF;
             DROP TABLE IF EXISTS connection_history;
             DROP TABLE IF EXISTS profile_vnc_config;
             DROP TABLE IF EXISTS profile_rdp_ha;
             DROP TABLE IF EXISTS profile_rdp_channels;
             DROP TABLE IF EXISTS profile_rdp_graphics;
             DROP TABLE IF EXISTS profile_rdp_display;
             DROP TABLE IF EXISTS profile_rdp_security;
             DROP TABLE IF EXISTS profile_rdp_endpoint;
             DROP TABLE IF EXISTS profile_serial_ext;
             DROP TABLE IF EXISTS profile_rlogin_ext;
             DROP TABLE IF EXISTS profile_telnet_ext;
             DROP TABLE IF EXISTS profile_mosh_ext;
             DROP TABLE IF EXISTS profile_ssh_ext;
             DROP TABLE IF EXISTS profile_auth_policy;
             DROP TABLE IF EXISTS profile_terminal_policy;
             DROP TABLE IF EXISTS profile_security_policy;
             DROP TABLE IF EXISTS profile_tunnel_policy;
             DROP TABLE IF EXISTS profile_transport_policy;
             DROP TABLE IF EXISTS profile_common;
             DROP TABLE IF EXISTS connection_profiles;
             DROP TABLE IF EXISTS runtime_session_snapshots;
             DROP TABLE IF EXISTS connection_nodes;
             PRAGMA foreign_keys = ON;",
        )
        .map_err(|error| {
            AppError::Database(format!("Reset legacy connection schema failed: {error}"))
        })?;

    Ok(())
}

fn migrate_serial_port_range_schema(connection: &Connection) -> Result<()> {
    migrate_connection_history_port_range_schema(connection)?;
    migrate_profile_common_port_range_schema(connection)?;
    Ok(())
}

fn migrate_connection_history_port_range_schema(connection: &Connection) -> Result<()> {
    if !table_port_check_uses_legacy_range(connection, "connection_history")? {
        return Ok(());
    }

    log::info!("Migrating connection_history port range to support serial baud rates");
    connection
        .execute_batch(
            r#"
            ALTER TABLE connection_history RENAME TO connection_history_legacy;

            CREATE TABLE connection_history (
              history_id INTEGER PRIMARY KEY AUTOINCREMENT,
              connection_id TEXT NOT NULL REFERENCES connection_nodes(id) ON DELETE CASCADE,
              connection_name TEXT NOT NULL,
              protocol TEXT NOT NULL CHECK (protocol IN ('ssh', 'mosh', 'telnet', 'rlogin', 'serial', 'rdp', 'vnc')),
              host TEXT NOT NULL,
              port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 4000000),
              username TEXT NOT NULL DEFAULT '',
              connected_at INTEGER NOT NULL
            );

            INSERT INTO connection_history (
              history_id, connection_id, connection_name, protocol, host, port, username, connected_at
            )
            SELECT history_id, connection_id, connection_name, protocol, host, port, username, connected_at
            FROM connection_history_legacy;

            DROP TABLE connection_history_legacy;
            "#,
        )
        .map_err(|error| {
            AppError::Database(format!(
                "Migrate connection_history port range schema failed: {error}"
            ))
        })?;

    Ok(())
}

fn migrate_profile_common_port_range_schema(connection: &Connection) -> Result<()> {
    if !table_port_check_uses_legacy_range(connection, "profile_common")? {
        return Ok(());
    }

    log::info!("Migrating profile_common port range to support serial baud rates");
    connection
        .execute_batch(
            r#"
            ALTER TABLE profile_common RENAME TO profile_common_legacy;

            CREATE TABLE profile_common (
              profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
              host TEXT NOT NULL DEFAULT '',
              port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 4000000),
              username TEXT NOT NULL DEFAULT '',
              remark TEXT NOT NULL DEFAULT ''
            );

            INSERT INTO profile_common (profile_id, host, port, username, remark)
            SELECT profile_id, host, port, username, remark
            FROM profile_common_legacy;

            DROP TABLE profile_common_legacy;
            "#,
        )
        .map_err(|error| {
            AppError::Database(format!(
                "Migrate profile_common port range schema failed: {error}"
            ))
        })?;

    Ok(())
}

fn table_port_check_uses_legacy_range(connection: &Connection, table_name: &str) -> Result<bool> {
    let table_sql = connection
        .query_row(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?1",
            [table_name],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| {
            AppError::Database(format!(
                "Read sqlite table schema for `{table_name}` failed: {error}"
            ))
        })?;

    let Some(table_sql) = table_sql else {
        return Ok(false);
    };

    let normalized = table_sql
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_ascii_lowercase();
    Ok(normalized.contains("port between 1 and 65535"))
}

fn migrate_scheduler_schema(connection: &Connection) -> Result<()> {
    if !scheduler_schema_requires_reset(connection)? {
        return Ok(());
    }

    log::info!("Resetting legacy scheduler schema to the new script-reference model");
    connection
        .execute_batch(
            "DROP TABLE IF EXISTS scheduler_run_state;
             DROP TABLE IF EXISTS scheduler_task_runs;
             DROP TABLE IF EXISTS scheduler_task_steps;
             DROP TABLE IF EXISTS scheduler_tasks;",
        )
        .map_err(|error| {
            AppError::Database(format!("Reset legacy scheduler schema failed: {error}"))
        })?;

    Ok(())
}

fn migrate_scheduler_task_steps_scope_schema(connection: &Connection) -> Result<()> {
    let table_sql = connection
        .query_row(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'scheduler_task_steps'",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| {
            AppError::Database(format!("Read scheduler_task_steps schema failed: {error}"))
        })?;

    let Some(table_sql) = table_sql else {
        return Ok(());
    };

    let normalized = table_sql.to_ascii_lowercase();
    if normalized.contains("primary key (task_id, id)") {
        return Ok(());
    }

    if !normalized.contains("id text primary key") {
        return Ok(());
    }

    log::info!("Migrating scheduler_task_steps to task-scoped step keys");
    connection
        .execute_batch(
            r#"
        ALTER TABLE scheduler_task_steps RENAME TO scheduler_task_steps_legacy;

        CREATE TABLE scheduler_task_steps (
          id TEXT NOT NULL,
          task_id TEXT NOT NULL REFERENCES scheduler_tasks(id) ON DELETE CASCADE,
          script_id TEXT NOT NULL,
          condition TEXT NOT NULL CHECK (condition IN ('always', 'onSuccess', 'onFailure')),
          step_order INTEGER NOT NULL,
          PRIMARY KEY (task_id, id),
          UNIQUE(task_id, step_order)
        );

        INSERT INTO scheduler_task_steps (id, task_id, script_id, condition, step_order)
        SELECT id, task_id, script_id, condition, step_order
        FROM scheduler_task_steps_legacy;

        DROP TABLE scheduler_task_steps_legacy;
        "#,
        )
        .map_err(|error| {
            AppError::Database(format!(
                "Migrate scheduler_task_steps task-scoped key schema failed: {error}"
            ))
        })?;

    Ok(())
}

fn scheduler_schema_requires_reset(connection: &Connection) -> Result<bool> {
    let task_columns = table_columns(connection, "scheduler_tasks")?;
    let step_columns = table_columns(connection, "scheduler_task_steps")?;

    if task_columns.is_empty() && step_columns.is_empty() {
        return Ok(false);
    }

    Ok(task_columns
        .iter()
        .any(|column| column == "source_task_json")
        || task_columns
            .iter()
            .any(|column| column == "cron_expression")
        || !task_columns.iter().any(|column| column == "max_retries")
        || !task_columns
            .iter()
            .any(|column| column == "retry_delay_seconds")
        || !task_columns.iter().any(|column| column == "schedule_kind")
        || !task_columns.iter().any(|column| column == "schedule_every")
        || !task_columns.iter().any(|column| column == "schedule_hour")
        || !task_columns
            .iter()
            .any(|column| column == "schedule_minute")
        || step_columns.iter().any(|column| column == "command")
        || !step_columns.iter().any(|column| column == "script_id"))
}

fn table_columns(connection: &Connection, table_name: &str) -> Result<Vec<String>> {
    let pragma = format!("PRAGMA table_info({table_name})");
    let mut stmt = connection.prepare(&pragma).map_err(|error| {
        AppError::Database(format!(
            "Read sqlite table info for `{table_name}` failed: {error}"
        ))
    })?;

    let rows = stmt
        .query_map([], |row| row.get::<_, String>(1))
        .map_err(|error| {
            AppError::Database(format!(
                "Query sqlite table info for `{table_name}` failed: {error}"
            ))
        })?;

    rows.collect::<std::result::Result<Vec<_>, _>>()
        .map_err(|error| {
            AppError::Database(format!(
                "Decode sqlite table info for `{table_name}` failed: {error}"
            ))
        })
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

fn migrate_profile_transport_policy_v3_columns(connection: &Connection) -> Result<()> {
    let columns = table_columns(connection, "profile_transport_policy")?;
    if columns.is_empty() {
        return Ok(());
    }

    if !columns.iter().any(|column| column == "jitter_ratio") {
        connection
            .execute(
                "ALTER TABLE profile_transport_policy ADD COLUMN jitter_ratio REAL NOT NULL DEFAULT 0.15 CHECK (jitter_ratio BETWEEN 0.0 AND 1.0)",
                [],
            )
            .map_err(|error| {
                AppError::Database(format!(
                    "Add profile_transport_policy.jitter_ratio failed: {error}"
                ))
            })?;
    }

    if !columns
        .iter()
        .any(|column| column == "route_probe_timeout_ms")
    {
        connection
            .execute(
                "ALTER TABLE profile_transport_policy ADD COLUMN route_probe_timeout_ms INTEGER NOT NULL DEFAULT 2000 CHECK (route_probe_timeout_ms BETWEEN 250 AND 120000)",
                [],
            )
            .map_err(|error| {
                AppError::Database(format!(
                    "Add profile_transport_policy.route_probe_timeout_ms failed: {error}"
                ))
            })?;
    }

    if !columns
        .iter()
        .any(|column| column == "route_health_window_ms")
    {
        connection
            .execute(
                "ALTER TABLE profile_transport_policy ADD COLUMN route_health_window_ms INTEGER NOT NULL DEFAULT 15000 CHECK (route_health_window_ms BETWEEN 1000 AND 300000)",
                [],
            )
            .map_err(|error| {
                AppError::Database(format!(
                    "Add profile_transport_policy.route_health_window_ms failed: {error}"
                ))
            })?;
    }

    Ok(())
}

fn migrate_profile_tunnel_policy_schema(connection: &Connection) -> Result<()> {
    connection
        .execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS profile_tunnel_policy (
              profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
              tunnel_enabled INTEGER NOT NULL DEFAULT 0 CHECK (tunnel_enabled IN (0, 1)),
              tunnel_host TEXT NOT NULL DEFAULT '',
              tunnel_port INTEGER NOT NULL DEFAULT 22 CHECK (tunnel_port BETWEEN 1 AND 65535),
              tunnel_auth_secret_ref TEXT NOT NULL DEFAULT ''
            );
            "#,
        )
        .map_err(|error| {
            AppError::Database(format!(
                "Initialize profile_tunnel_policy schema failed: {error}"
            ))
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

    use super::initialize_connection;

    #[test]
    fn fresh_database_is_initialized_with_core_tables() {
        let connection = Connection::open_in_memory().expect("open in-memory sqlite");

        initialize_connection(&connection).expect("initialize fresh schema");

        let connection_nodes_tables = connection
            .query_row(
                "SELECT COUNT(*)
                 FROM sqlite_master
                 WHERE type = 'table' AND name = 'connection_nodes'",
                [],
                |row| row.get::<_, i64>(0),
            )
            .expect("read connection_nodes presence");
        assert_eq!(connection_nodes_tables, 1);
    }

    #[test]
    fn existing_database_is_reinitialized() {
        let connection = Connection::open_in_memory().expect("open in-memory sqlite");
        connection
            .execute_batch(
                "CREATE TABLE connection_nodes (
                    id TEXT PRIMARY KEY,
                    kind TEXT NOT NULL
                );",
            )
            .expect("seed legacy schema");

        initialize_connection(&connection).expect("reinitialize legacy schema");

        connection
            .execute(
                "INSERT INTO connection_nodes (
                    id, kind, parent_id, name, sort_order, created_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                (
                    "node-1",
                    "folder",
                    Option::<String>::None,
                    "Folder",
                    0_i64,
                    1_710_000_000_000_i64,
                    1_710_000_000_000_i64,
                ),
            )
            .expect("connection_nodes schema should be recreated");
    }

    #[test]
    fn scheduler_task_steps_allow_same_step_id_across_different_tasks() {
        let connection = Connection::open_in_memory().expect("open in-memory sqlite");
        connection
            .execute_batch(
                r#"
                CREATE TABLE scheduler_tasks (
                  id TEXT PRIMARY KEY,
                  name TEXT NOT NULL,
                  connection_id TEXT NOT NULL,
                  schedule_kind TEXT NOT NULL,
                  schedule_every INTEGER NOT NULL,
                  schedule_hour INTEGER NOT NULL,
                  schedule_minute INTEGER NOT NULL,
                  enabled INTEGER NOT NULL,
                  max_retries INTEGER NOT NULL,
                  retry_delay_seconds INTEGER NOT NULL,
                  created_at INTEGER NOT NULL,
                  updated_at INTEGER NOT NULL
                );

                CREATE TABLE scheduler_task_steps (
                  id TEXT PRIMARY KEY,
                  task_id TEXT NOT NULL REFERENCES scheduler_tasks(id) ON DELETE CASCADE,
                  script_id TEXT NOT NULL,
                  condition TEXT NOT NULL,
                  step_order INTEGER NOT NULL
                );
                "#,
            )
            .expect("seed legacy scheduler schema");

        initialize_connection(&connection).expect("initialize and migrate scheduler schema");

        connection
            .execute(
                "INSERT INTO scheduler_tasks (
                    id, name, connection_id, schedule_kind, schedule_every, schedule_hour,
                    schedule_minute, enabled, max_retries, retry_delay_seconds, created_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                (
                    "task-1",
                    "Task 1",
                    "conn-1",
                    "hours",
                    1_i64,
                    0_i64,
                    0_i64,
                    1_i64,
                    3_i64,
                    5_i64,
                    1_i64,
                    1_i64,
                ),
            )
            .expect("insert first task");
        connection
            .execute(
                "INSERT INTO scheduler_tasks (
                    id, name, connection_id, schedule_kind, schedule_every, schedule_hour,
                    schedule_minute, enabled, max_retries, retry_delay_seconds, created_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                (
                    "task-2",
                    "Task 2",
                    "conn-2",
                    "hours",
                    1_i64,
                    0_i64,
                    0_i64,
                    1_i64,
                    3_i64,
                    5_i64,
                    1_i64,
                    1_i64,
                ),
            )
            .expect("insert second task");

        connection
            .execute(
                "INSERT INTO scheduler_task_steps (id, task_id, script_id, condition, step_order)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                ("step-1", "task-1", "script-a", "always", 0_i64),
            )
            .expect("insert first task step");
        connection
            .execute(
                "INSERT INTO scheduler_task_steps (id, task_id, script_id, condition, step_order)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                ("step-1", "task-2", "script-b", "always", 0_i64),
            )
            .expect("insert second task step with same step id");
    }

    #[test]
    fn existing_database_migrates_serial_port_range_constraints() {
        let connection = Connection::open_in_memory().expect("open in-memory sqlite");
        connection
            .execute_batch(
                r#"
                CREATE TABLE connection_nodes (
                  id TEXT PRIMARY KEY,
                  kind TEXT NOT NULL,
                  parent_id TEXT NULL,
                  name TEXT NOT NULL,
                  sort_order INTEGER NOT NULL DEFAULT 0,
                  created_at INTEGER NOT NULL,
                  updated_at INTEGER NOT NULL
                );

                CREATE TABLE connection_profiles (
                  profile_id TEXT PRIMARY KEY,
                  node_id TEXT UNIQUE NOT NULL REFERENCES connection_nodes(id) ON DELETE CASCADE,
                  protocol TEXT NOT NULL,
                  created_at INTEGER NOT NULL,
                  updated_at INTEGER NOT NULL
                );

                CREATE TABLE profile_common (
                  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
                  host TEXT NOT NULL DEFAULT '',
                  port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
                  username TEXT NOT NULL DEFAULT '',
                  remark TEXT NOT NULL DEFAULT ''
                );

                CREATE TABLE connection_history (
                  history_id INTEGER PRIMARY KEY AUTOINCREMENT,
                  connection_id TEXT NOT NULL REFERENCES connection_nodes(id) ON DELETE CASCADE,
                  connection_name TEXT NOT NULL,
                  protocol TEXT NOT NULL CHECK (protocol IN ('ssh', 'mosh', 'telnet', 'rlogin', 'serial', 'rdp', 'vnc')),
                  host TEXT NOT NULL,
                  port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
                  username TEXT NOT NULL DEFAULT '',
                  connected_at INTEGER NOT NULL
                );
                "#,
            )
            .expect("seed legacy schema with old port range");

        connection
            .execute(
                "INSERT INTO connection_nodes (id, kind, parent_id, name, sort_order, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                (
                    "conn-1",
                    "config",
                    Option::<String>::None,
                    "Serial",
                    0_i64,
                    1_i64,
                    1_i64,
                ),
            )
            .expect("insert connection node");
        connection
            .execute(
                "INSERT INTO connection_profiles (profile_id, node_id, protocol, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                ("profile-1", "conn-1", "serial", 1_i64, 1_i64),
            )
            .expect("insert connection profile");
        connection
            .execute(
                "INSERT INTO profile_common (profile_id, host, port, username, remark)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                ("profile-1", "COM3", 9600_i64, "", ""),
            )
            .expect("insert legacy profile_common row");
        connection
            .execute(
                "INSERT INTO connection_history (connection_id, connection_name, protocol, host, port, username, connected_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                ("conn-1", "Serial", "serial", "COM3", 9600_i64, "", 1_i64),
            )
            .expect("insert legacy connection_history row");

        initialize_connection(&connection).expect("migrate schema");

        connection
            .execute(
                "UPDATE profile_common SET port = ?1 WHERE profile_id = ?2",
                (115200_i64, "profile-1"),
            )
            .expect("profile_common should accept serial baud rate over 65535");
        connection
            .execute(
                "INSERT INTO connection_history (connection_id, connection_name, protocol, host, port, username, connected_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                ("conn-1", "Serial", "serial", "COM3", 115200_i64, "", 2_i64),
            )
            .expect("connection_history should accept serial baud rate over 65535");
    }
}
