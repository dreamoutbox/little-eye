use clickhouse::Row;
use serde::Deserialize;
use uuid::Uuid;

use crate::SessionSummary;

/// ClickHouse row projection returned by aggregated `sessions` + `identities` queries.
#[derive(Debug, Clone, Row, Deserialize)]
pub(crate) struct SessionListRow {
    #[serde(with = "clickhouse::serde::uuid")]
    pub(crate) session_id: Uuid,
    pub(crate) anon_id: String,
    pub(crate) user_id: Option<String>,
    pub(crate) started_at: i64,
    pub(crate) ended_at: i64,
    pub(crate) url: String,
    pub(crate) user_agent: String,
    pub(crate) ip_address: String,
    pub(crate) event_count: u64,
    pub(crate) error_count: u64,
}

impl SessionListRow {
    pub(crate) fn into_summary(self) -> SessionSummary {
        SessionSummary {
            session_id: self.session_id,
            anon_id: self.anon_id,
            user_id: self.user_id,
            started_at: self.started_at,
            ended_at: self.ended_at,
            url: self.url,
            user_agent: self.user_agent,
            ip_address: self.ip_address,
            event_count: self.event_count,
            error_count: self.error_count,
        }
    }
}
