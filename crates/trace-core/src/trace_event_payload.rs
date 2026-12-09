use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

/// Common envelope carried by every [`TraceEvent`](crate::TraceEvent) variant.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TraceEventPayload {
    /// Unique identifier for this individual event (generated on ingest if omitted).
    #[serde(default = "Uuid::new_v4")]
    pub event_id: Uuid,
    /// Unix epoch timestamp in milliseconds recorded by the client.
    pub timestamp: i64,
    /// Monotonic per-session sequence counter used to break timestamp ties.
    #[serde(default)]
    pub seq: u64,
    /// Raw rrweb event JSON payload preserved verbatim for replay fidelity.
    pub raw: Value,
}
