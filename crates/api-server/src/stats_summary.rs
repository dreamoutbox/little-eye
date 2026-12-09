use serde::{Deserialize, Serialize};

use crate::DailyStats;

/// Aggregate session statistics returned by `GET /v1/stats/summary`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StatsSummaryResponse {
    /// Total number of non-deleted sessions.
    pub total_sessions: u64,
    /// Total number of trace events across non-deleted sessions.
    pub total_events: u64,
    /// Number of non-deleted sessions containing at least one error event.
    pub sessions_with_errors: u64,
    /// Fraction of sessions with errors (`0.0` when `total_sessions == 0`).
    pub error_rate: f64,
    /// Daily session and error breakdown ordered ascending by UTC date.
    pub sessions_per_day: Vec<DailyStats>,
}
