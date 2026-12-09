use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Alias event linking an anonymous browser ID to an authenticated user ID.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct IdentifyEvent {
    /// Active session during which `identify()` was invoked, if any.
    pub session_id: Option<Uuid>,
    /// Anonymous identifier previously assigned to this browser/device.
    pub anon_id: String,
    /// Application-supplied authenticated user identifier.
    pub user_id: String,
    /// Unix epoch timestamp in milliseconds when `identify()` occurred.
    pub timestamp: i64,
}
