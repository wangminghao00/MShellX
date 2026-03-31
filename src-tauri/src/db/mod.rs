//! Shared database module, initialized once at application startup.

mod migrate;
pub(crate) mod path;

use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::sync::{Arc, Mutex, MutexGuard};

use rusqlite::{Connection, OptionalExtension, Params, Row, Transaction};

use crate::errors::{AppError, Result};

use self::migrate::initialize_connection;
use self::path::resolve_db_path;

#[derive(Debug, Clone)]
pub struct Db {
    connection: Arc<Mutex<Connection>>,
    db_path: Arc<PathBuf>,
}

pub struct DbTx<'conn> {
    tx: Transaction<'conn>,
    db_path: Arc<PathBuf>,
}

static DB_INSTANCE: OnceLock<Db> = OnceLock::new();

impl Db {
    pub fn new() -> Result<Self> {
        let db_path = resolve_db_path()?;
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)?;
        }

        let connection = Connection::open(&db_path)
            .map_err(|error| AppError::Database(format!("Open sqlite failed: {error}")))?;
        initialize_connection(&connection)?;

        Ok(Self {
            connection: Arc::new(Mutex::new(connection)),
            db_path: Arc::new(db_path),
        })
    }

    pub fn lock(&self) -> Result<MutexGuard<'_, Connection>> {
        self.connection
            .lock()
            .map_err(|_| AppError::Database("Acquire sqlite connection lock failed".into()))
    }

    pub fn execute<P>(&self, sql: &str, params: P) -> Result<usize>
    where
        P: Params,
    {
        let conn = self.lock()?;
        conn.execute(sql, params).map_err(|error| {
            log_db_error("execute", self.db_path.as_path(), sql, &error);
            AppError::Database(format!("Execute SQL failed: {error}"))
        })
    }

    pub fn query_list<T, P, F>(&self, sql: &str, params: P, mapper: F) -> Result<Vec<T>>
    where
        P: Params,
        F: FnMut(&Row<'_>) -> rusqlite::Result<T>,
    {
        let conn = self.lock()?;
        let mut stmt = conn.prepare(sql).map_err(|error| {
            log_db_error("prepare", self.db_path.as_path(), sql, &error);
            AppError::Database(format!("Prepare SQL failed: {error}"))
        })?;
        let rows = stmt.query_map(params, mapper).map_err(|error| {
            log_db_error("query_list", self.db_path.as_path(), sql, &error);
            AppError::Database(format!("Query list failed: {error}"))
        })?;
        rows.collect::<std::result::Result<Vec<_>, _>>()
            .map_err(|error| {
                log_db_error("map_query_list", self.db_path.as_path(), sql, &error);
                AppError::Database(format!("Map query list failed: {error}"))
            })
    }

    pub fn query_optional<T, P, F>(&self, sql: &str, params: P, mapper: F) -> Result<Option<T>>
    where
        P: Params,
        F: FnOnce(&Row<'_>) -> rusqlite::Result<T>,
    {
        let conn = self.lock()?;
        let mut stmt = conn.prepare(sql).map_err(|error| {
            log_db_error("prepare", self.db_path.as_path(), sql, &error);
            AppError::Database(format!("Prepare SQL failed: {error}"))
        })?;
        stmt.query_row(params, mapper).optional().map_err(|error| {
            log_db_error("query_optional", self.db_path.as_path(), sql, &error);
            AppError::Database(format!("Query optional failed: {error}"))
        })
    }

    pub fn with_tx<T, F>(&self, f: F) -> Result<T>
    where
        F: FnOnce(&DbTx<'_>) -> Result<T>,
    {
        let conn = self.lock()?;
        let tx = conn
            .unchecked_transaction()
            .map_err(|error| AppError::Database(format!("Begin transaction failed: {error}")))?;
        let db_tx = DbTx {
            tx,
            db_path: self.db_path.clone(),
        };
        let result = f(&db_tx)?;
        db_tx
            .tx
            .commit()
            .map_err(|error| AppError::Database(format!("Commit transaction failed: {error}")))?;
        Ok(result)
    }

    #[must_use]
    pub fn path(&self) -> &PathBuf {
        &self.db_path
    }
}

impl<'conn> DbTx<'conn> {
    pub fn execute<P>(&self, sql: &str, params: P) -> Result<usize>
    where
        P: Params,
    {
        self.tx.execute(sql, params).map_err(|error| {
            log_db_error("tx_execute", self.db_path.as_path(), sql, &error);
            AppError::Database(format!("Execute transactional SQL failed: {error}"))
        })
    }

    pub fn query_list<T, P, F>(&self, sql: &str, params: P, mapper: F) -> Result<Vec<T>>
    where
        P: Params,
        F: FnMut(&Row<'_>) -> rusqlite::Result<T>,
    {
        let mut stmt = self.tx.prepare(sql).map_err(|error| {
            log_db_error("tx_prepare", self.db_path.as_path(), sql, &error);
            AppError::Database(format!("Prepare transactional SQL failed: {error}"))
        })?;
        let rows = stmt.query_map(params, mapper).map_err(|error| {
            log_db_error("tx_query_list", self.db_path.as_path(), sql, &error);
            AppError::Database(format!("Transactional query list failed: {error}"))
        })?;
        rows.collect::<std::result::Result<Vec<_>, _>>()
            .map_err(|error| {
                log_db_error("tx_map_query_list", self.db_path.as_path(), sql, &error);
                AppError::Database(format!("Map transactional query list failed: {error}"))
            })
    }

    pub fn query_optional<T, P, F>(&self, sql: &str, params: P, mapper: F) -> Result<Option<T>>
    where
        P: Params,
        F: FnOnce(&Row<'_>) -> rusqlite::Result<T>,
    {
        let mut stmt = self.tx.prepare(sql).map_err(|error| {
            log_db_error("tx_prepare", self.db_path.as_path(), sql, &error);
            AppError::Database(format!("Prepare transactional SQL failed: {error}"))
        })?;
        stmt.query_row(params, mapper).optional().map_err(|error| {
            log_db_error("tx_query_optional", self.db_path.as_path(), sql, &error);
            AppError::Database(format!("Transactional query optional failed: {error}"))
        })
    }
}

fn log_db_error(operation: &str, db_path: &Path, sql: &str, error: &dyn std::fmt::Display) {
    let message = format!(
        "[db] op={} path={} sql={} error={}",
        operation,
        db_path.display(),
        summarize_sql(sql),
        error
    );
    eprintln!("{message}");
    log::error!("{message}");
}

fn summarize_sql(sql: &str) -> String {
    const MAX_SQL_CHARS: usize = 220;
    let compact = sql.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut chars = compact.chars();
    let shortened: String = chars.by_ref().take(MAX_SQL_CHARS).collect();
    if chars.next().is_some() {
        format!("{shortened}...")
    } else {
        shortened
    }
}

pub fn init() -> Result<()> {
    let db = Db::new()?;
    DB_INSTANCE
        .set(db)
        .map_err(|_| AppError::Database("Database already initialized".into()))?;
    Ok(())
}

pub fn instance() -> Result<&'static Db> {
    DB_INSTANCE
        .get()
        .ok_or_else(|| AppError::Database("Database not initialized".into()))
}

pub fn execute<P>(sql: &str, params: P) -> Result<usize>
where
    P: Params,
{
    instance()?.execute(sql, params)
}

pub fn query_list<T, P, F>(sql: &str, params: P, mapper: F) -> Result<Vec<T>>
where
    P: Params,
    F: FnMut(&Row<'_>) -> rusqlite::Result<T>,
{
    instance()?.query_list(sql, params, mapper)
}

pub fn query_optional<T, P, F>(sql: &str, params: P, mapper: F) -> Result<Option<T>>
where
    P: Params,
    F: FnOnce(&Row<'_>) -> rusqlite::Result<T>,
{
    instance()?.query_optional(sql, params, mapper)
}

pub fn with_tx<T, F>(f: F) -> Result<T>
where
    F: FnOnce(&DbTx<'_>) -> Result<T>,
{
    instance()?.with_tx(f)
}

pub fn tx_execute<P>(tx: &DbTx<'_>, sql: &str, params: P) -> Result<usize>
where
    P: Params,
{
    tx.execute(sql, params)
}
