use clickhouse::Row;
use serde::Serialize;
use uuid::Uuid;

/// Tombstone row inserted into `sessions` so deleted sessions disappear from listings immediately.
#[derive(Debug, Clone, Row, Serialize)]
pub(crate) struct SessionTombstoneRow {
    #[serde(with = "clickhouse::serde::uuid")]
    pub(crate) session_id: Uuid,
    pub(crate) anon_id: String,
    pub(crate) started_at: i64,
    pub(crate) ended_at: i64,
    pub(crate) user_agent: String,
    pub(crate) url: String,
    pub(crate) event_count: u64,
    pub(crate) error_count: u64,
    pub(crate) deleted_at: Option<i64>,
    pub(crate) user_id: Option<String>,
    pub(crate) ip_address: String,
    pub(crate) updated_at: i64,
}

impl SessionTombstoneRow {
    pub(crate) fn new(session_id: Uuid, deleted_at_ms: i64) -> Self {
        Self {
            session_id,
            anon_id: String::new(),
            started_at: deleted_at_ms,
            ended_at: deleted_at_ms,
            user_agent: String::new(),
            url: String::new(),
            event_count: 0,
            error_count: 0,
            deleted_at: Some(deleted_at_ms),
            user_id: None,
            ip_address: String::new(),
            updated_at: deleted_at_ms,
        }
    }
}
