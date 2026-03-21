use std::sync::Arc;

use serde::de::DeserializeOwned;
use serde::Serialize;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::daemon::DaemonClient;
use crate::errors::Result;

pub(super) fn invoke<R, P>(
    client: &Arc<DaemonClient>,
    locale: ApiLocale,
    command: &str,
    payload: P,
) -> Result<ApiResponse<R>>
where
    R: DeserializeOwned,
    P: Serialize,
{
    client.invoke(locale, command, payload)
}
