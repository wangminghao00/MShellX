use crate::errors::AppError;

pub(super) fn transfer_error(context: &str, error: impl std::fmt::Display) -> AppError {
    AppError::Transfer(format!("{context} - {error}"))
}
