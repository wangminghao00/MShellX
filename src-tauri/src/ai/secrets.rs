use keyring::Entry;

use crate::errors::{AppError, Result};

const AI_SECRET_SERVICE: &str = "mshellx.ai";

pub fn set_secret(secret_ref: &str, value: &str) -> Result<()> {
    let entry = entry(secret_ref)?;
    entry
        .set_password(value)
        .map_err(|error| AppError::Other(format!("Store AI secret failed: {error}")))?;
    Ok(())
}

pub fn get_secret(secret_ref: &str) -> Result<Option<String>> {
    let entry = entry(secret_ref)?;
    match entry.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(error) if is_no_entry_error(&error.to_string()) => Ok(None),
        Err(error) => Err(AppError::Other(format!("Read AI secret failed: {error}"))),
    }
}

pub fn delete_secret(secret_ref: &str) -> Result<()> {
    let entry = entry(secret_ref)?;
    match entry.delete_credential() {
        Ok(()) => Ok(()),
        Err(error) if is_no_entry_error(&error.to_string()) => Ok(()),
        Err(error) => Err(AppError::Other(format!("Delete AI secret failed: {error}"))),
    }
}

pub fn has_secret(secret_ref: &str) -> Result<bool> {
    Ok(get_secret(secret_ref)?.is_some())
}

fn entry(secret_ref: &str) -> Result<Entry> {
    Entry::new(AI_SECRET_SERVICE, secret_ref)
        .map_err(|error| AppError::Other(format!("Create AI keyring entry failed: {error}")))
}

fn is_no_entry_error(message: &str) -> bool {
    let lower = message.to_ascii_lowercase();
    lower.contains("no entry")
        || lower.contains("credential not found")
        || lower.contains("item not found")
        || lower.contains("element not found")
        || lower.contains("not found")
}
