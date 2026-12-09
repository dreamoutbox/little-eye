use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Summary metadata and resolved identity for a single recorded session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SessionSummary {
    /// Unique identifier for the recorded session.
    pub session_id: Uuid,
    /// Client-generated anonymous browser identifier.
    pub anon_id: String,
    /// Resolved authenticated user identifier (from `identities` or session metadata).
    pub user_id: Option<String>,
    /// Earliest event timestamp in Unix epoch milliseconds.
    pub started_at: i64,
    /// Latest event timestamp in Unix epoch milliseconds.
    pub ended_at: i64,
    /// Most recent page URL observed for the session.
    pub url: String,
    /// Most recent browser user-agent observed for the session.
    pub user_agent: String,
    /// Client IPv4 or IPv6 address resolved at ingestion.
    pub ip_address: String,
    /// Total number of trace events recorded in the session.
    pub event_count: u64,
    /// Total number of error events recorded in the session.
    pub error_count: u64,
}
