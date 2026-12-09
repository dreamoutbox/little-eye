use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

/// Ordered replay event stream returned by `GET /v1/sessions/{id}/events`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SessionEventsResponse {
    /// Unique identifier of the requested session.
    pub session_id: Uuid,
    /// Raw rrweb JSON event objects ordered by `(timestamp ASC, seq ASC)`.
    pub events: Vec<Value>,
}
