use clickhouse::Row;
use serde::Serialize;
use uuid::Uuid;

/// Row representation for bulk inserts into the `little_eye.sessions` ClickHouse table.
#[derive(Debug, Clone, PartialEq, Eq, Row, Serialize)]
pub struct SessionRow {
    /// Unique identifier for the recorded session.
    #[serde(with = "clickhouse::serde::uuid")]
    pub session_id: Uuid,
    /// Client-generated anonymous browser identifier.
    pub anon_id: String,
    /// Earliest event timestamp in milliseconds (`DateTime64(3, 'UTC')`).
    pub started_at: i64,
    /// Latest event timestamp in milliseconds (`DateTime64(3, 'UTC')`).
    pub ended_at: i64,
    /// Browser user-agent string associated with the session.
    pub user_agent: String,
    /// Page URL associated with the session.
    pub url: String,
    /// Number of trace events aggregated in this session batch.
    pub event_count: u64,
    /// Number of error events aggregated in this session batch.
    pub error_count: u64,
    /// Soft-delete timestamp in milliseconds (`None` for active sessions).
    pub deleted_at: Option<i64>,
    /// Authenticated user identifier when `identify()` has been called.
    pub user_id: Option<String>,
    /// Client IPv4 or IPv6 address resolved at ingestion.
    pub ip_address: String,
    /// Consumer flush/update timestamp in milliseconds (`DateTime64(3, 'UTC')`).
    pub updated_at: i64,
}
