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
    connection
        .execute_batch(SCHEMA_SQL)
        .map_err(|error| AppError::Database(format!("Initialize sqlite schema failed: {error}")))?;
    migrate_scheduler_task_steps_scope_schema(connection)?;

    drop_legacy_connection_configs_table(connection)?;
    migrate_vnc_trust_schema(connection)?;
    migrate_vnc_custom_ca_schema(connection)?;
    migrate_ssh_known_hosts_schema(connection)?;
    migrate_ai_provider_profiles_schema(connection)?;
    migrate_ai_agent_runs_schema(connection)?;
    ensure_supported_secrets_store_algorithms(connection)?;
    Ok(())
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
    connection.execute_batch(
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

    Ok(
        task_columns.iter().any(|column| column == "source_task_json")
            || task_columns.iter().any(|column| column == "cron_expression")
            || !task_columns.iter().any(|column| column == "max_retries")
            || !task_columns
                .iter()
                .any(|column| column == "retry_delay_seconds")
            || !task_columns.iter().any(|column| column == "schedule_kind")
            || !task_columns.iter().any(|column| column == "schedule_every")
            || !task_columns.iter().any(|column| column == "schedule_hour")
            || !task_columns.iter().any(|column| column == "schedule_minute")
            || step_columns.iter().any(|column| column == "command")
            || !step_columns.iter().any(|column| column == "script_id"),
    )
}

fn table_columns(connection: &Connection, table_name: &str) -> Result<Vec<String>> {
    let pragma = format!("PRAGMA table_info({table_name})");
    let mut stmt = connection.prepare(&pragma).map_err(|error| {
        AppError::Database(format!("Read sqlite table info for `{table_name}` failed: {error}"))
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

fn migrate_ai_provider_profiles_schema(connection: &Connection) -> Result<()> {
    let table_sql = connection
        .query_row(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ai_provider_profiles'",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| {
            AppError::Database(format!("Read ai_provider_profiles schema failed: {error}"))
        })?;

    let Some(table_sql) = table_sql else {
        return Ok(());
    };

    let normalized = table_sql.replace(' ', "").to_ascii_lowercase();
    if normalized.contains("'codex'") {
        return Ok(());
    }

    let has_health_table = connection
        .query_row(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'ai_provider_health'",
            [],
            |_| Ok(()),
        )
        .optional()
        .map_err(|error| {
            AppError::Database(format!("Read ai_provider_health presence failed: {error}"))
        })?
        .is_some();

    log::info!("Migrating ai_provider_profiles schema to support Codex providers");

    let health_migration_sql = if has_health_table {
        r#"
        ALTER TABLE ai_provider_health RENAME TO ai_provider_health_legacy;
        "#
    } else {
        ""
    };

    let health_restore_sql = if has_health_table {
        r#"
        CREATE TABLE ai_provider_health (
          profile_id TEXT PRIMARY KEY REFERENCES ai_provider_profiles(profile_id) ON DELETE CASCADE,
          status TEXT NOT NULL CHECK (status IN ('unknown', 'healthy', 'degraded', 'unhealthy', 'circuitOpen')),
          last_error TEXT NOT NULL DEFAULT '',
          consecutive_failures INTEGER NOT NULL DEFAULT 0,
          circuit_open_until INTEGER NULL,
          updated_at INTEGER NOT NULL
        );

        INSERT INTO ai_provider_health (
          profile_id, status, last_error, consecutive_failures, circuit_open_until, updated_at
        )
        SELECT
          profile_id, status, last_error, consecutive_failures, circuit_open_until, updated_at
        FROM ai_provider_health_legacy;

        DROP TABLE ai_provider_health_legacy;
        "#
    } else {
        ""
    };

    let migration_sql = format!(
        r#"
        PRAGMA foreign_keys = OFF;

        DROP INDEX IF EXISTS idx_ai_provider_profiles_updated_at;
        {health_migration_sql}
        ALTER TABLE ai_provider_profiles RENAME TO ai_provider_profiles_legacy;

        CREATE TABLE ai_provider_profiles (
          profile_id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          kind TEXT NOT NULL CHECK (kind IN ('codex', 'openAi', 'claude', 'ollama')),
          base_url TEXT NOT NULL DEFAULT '',
          default_model TEXT NOT NULL DEFAULT '',
          default_embedding_model TEXT NOT NULL DEFAULT '',
          enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
          timeout_ms INTEGER NOT NULL DEFAULT 30000,
          max_retries INTEGER NOT NULL DEFAULT 2,
          secret_ref TEXT NOT NULL DEFAULT '',
          config_json TEXT NOT NULL DEFAULT '{{}}',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        INSERT INTO ai_provider_profiles (
          profile_id, name, kind, base_url, default_model, default_embedding_model, enabled,
          timeout_ms, max_retries, secret_ref, config_json, created_at, updated_at
        )
        SELECT
          profile_id, name, kind, base_url, default_model, default_embedding_model, enabled,
          timeout_ms, max_retries, secret_ref, config_json, created_at, updated_at
        FROM ai_provider_profiles_legacy;

        DROP TABLE ai_provider_profiles_legacy;

        {health_restore_sql}

        CREATE INDEX IF NOT EXISTS idx_ai_provider_profiles_updated_at
          ON ai_provider_profiles(updated_at DESC);

        PRAGMA foreign_keys = ON;
        "#
    );

    connection.execute_batch(&migration_sql).map_err(|error| {
        AppError::Database(format!(
            "Migrate ai_provider_profiles Codex schema failed: {error}"
        ))
    })?;

    Ok(())
}

fn migrate_ai_agent_runs_schema(connection: &Connection) -> Result<()> {
    let columns = table_columns(connection, "ai_agent_runs")?;
    if columns.is_empty() || columns.iter().any(|column| column == "chat_options_json") {
        return Ok(());
    }

    connection
        .execute(
            "ALTER TABLE ai_agent_runs ADD COLUMN chat_options_json TEXT NOT NULL DEFAULT '{}'",
            [],
        )
        .map_err(|error| {
            AppError::Database(format!(
                "Add ai_agent_runs.chat_options_json column failed: {error}"
            ))
        })?;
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
    fn ai_provider_profiles_migrate_to_support_codex_kind() {
        let connection = Connection::open_in_memory().expect("open in-memory sqlite");
        connection
            .execute_batch(
                r#"
                CREATE TABLE ai_provider_profiles (
                  profile_id TEXT PRIMARY KEY,
                  name TEXT NOT NULL,
                  kind TEXT NOT NULL CHECK (kind IN ('openAi', 'claude', 'ollama')),
                  base_url TEXT NOT NULL DEFAULT '',
                  default_model TEXT NOT NULL DEFAULT '',
                  default_embedding_model TEXT NOT NULL DEFAULT '',
                  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
                  timeout_ms INTEGER NOT NULL DEFAULT 30000,
                  max_retries INTEGER NOT NULL DEFAULT 2,
                  secret_ref TEXT NOT NULL DEFAULT '',
                  config_json TEXT NOT NULL DEFAULT '{}',
                  created_at INTEGER NOT NULL,
                  updated_at INTEGER NOT NULL
                );

                CREATE TABLE ai_provider_health (
                  profile_id TEXT PRIMARY KEY REFERENCES ai_provider_profiles(profile_id) ON DELETE CASCADE,
                  status TEXT NOT NULL CHECK (status IN ('unknown', 'healthy', 'degraded', 'unhealthy', 'circuitOpen')),
                  last_error TEXT NOT NULL DEFAULT '',
                  consecutive_failures INTEGER NOT NULL DEFAULT 0,
                  circuit_open_until INTEGER NULL,
                  updated_at INTEGER NOT NULL
                );

                INSERT INTO ai_provider_profiles (
                  profile_id, name, kind, base_url, default_model, default_embedding_model, enabled,
                  timeout_ms, max_retries, secret_ref, config_json, created_at, updated_at
                ) VALUES (
                  'provider-openai', 'OpenAI', 'openAi', 'https://api.openai.com/v1', 'gpt-5.4', '',
                  1, 30000, 2, 'secret-ref', '{}', 1, 1
                );

                INSERT INTO ai_provider_health (
                  profile_id, status, last_error, consecutive_failures, circuit_open_until, updated_at
                ) VALUES ('provider-openai', 'healthy', '', 0, NULL, 1);
                "#,
            )
            .expect("seed legacy ai provider schema");

        initialize_connection(&connection).expect("migrate legacy ai provider schema");

        connection
            .execute(
                "INSERT INTO ai_provider_profiles (
                    profile_id, name, kind, base_url, default_model, default_embedding_model, enabled,
                    timeout_ms, max_retries, secret_ref, config_json, created_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                (
                    "provider-codex",
                    "Codex",
                    "codex",
                    "https://api.openai.com/v1",
                    "gpt-5.4",
                    "",
                    1_i64,
                    30_000_i64,
                    2_i64,
                    "",
                    "{}",
                    2_i64,
                    2_i64,
                ),
            )
            .expect("codex provider kind should be accepted after migration");

        let openai_name = connection
            .query_row(
                "SELECT name FROM ai_provider_profiles WHERE profile_id = 'provider-openai'",
                [],
                |row| row.get::<_, String>(0),
            )
            .expect("read preserved provider");
        assert_eq!(openai_name, "OpenAI");

        let health_count = connection
            .query_row("SELECT COUNT(*) FROM ai_provider_health", [], |row| {
                row.get::<_, i64>(0)
            })
            .expect("read preserved health rows");
        assert_eq!(health_count, 1);
    }
}
