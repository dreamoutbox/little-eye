use clickhouse::Row;
use serde::Deserialize;

use crate::DailyStats;

/// ClickHouse row holding per-day session and error counts in UTC.
#[derive(Debug, Clone, Row, Deserialize)]
pub(crate) struct DailyStatsRow {
    pub(crate) day: String,
    pub(crate) sessions: u64,
    pub(crate) error_sessions: u64,
}

impl DailyStatsRow {
    pub(crate) fn into_daily_stats(self) -> DailyStats {
        DailyStats {
            day: self.day,
            sessions: self.sessions,
            error_sessions: self.error_sessions,
        }
    }
}
