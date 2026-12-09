use serde::Deserialize;
use uuid::Uuid;

/// HTTP request payload accepted by `POST /v1/identify`.
///
/// Mirrors [`trace_core::IdentifyEvent`] while allowing `timestamp` to be omitted
/// and filled server-side in epoch milliseconds.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct IdentifyRequest {
    /// Active session during which `identify()` was invoked, if any.
    pub session_id: Option<Uuid>,
    /// Anonymous identifier previously assigned to this browser/device.
    pub anon_id: String,
    /// Application-supplied authenticated user identifier.
    pub user_id: String,
    /// Optional client Unix epoch timestamp in milliseconds; defaults to server time if omitted.
    pub timestamp: Option<i64>,
}
