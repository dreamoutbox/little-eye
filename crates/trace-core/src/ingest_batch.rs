use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::TraceEvent;

/// HTTP request payload sent by the frontend recorder to `POST /v1/trace`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct IngestBatchRequest {
    /// Unique identifier for the active recording session.
    pub session_id: Uuid,
    /// Client-generated anonymous identifier (`localStorage` UUID).
    pub anon_id: String,
    /// Authenticated user identifier if `identify()` has already been called.
    pub user_id: Option<String>,
    /// Page URL where the batch originated.
    pub url: Option<String>,
    /// Browser user-agent string reported by the client.
    pub user_agent: Option<String>,
    /// Ordered list of trace events buffered since the previous flush.
    pub events: Vec<TraceEvent>,
}
