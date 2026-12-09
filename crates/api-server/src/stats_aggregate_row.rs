use clickhouse::Row;
use serde::Deserialize;

/// ClickHouse row holding global session and event summary counters.
#[derive(Debug, Clone, Row, Deserialize)]
pub(crate) struct StatsAggregateRow {
    pub(crate) total_sessions: u64,
    pub(crate) total_events: u64,
    pub(crate) sessions_with_errors: u64,
}
