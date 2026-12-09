use serde::{Deserialize, Serialize};

/// Per-day session volume and error session count in UTC.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DailyStats {
    /// UTC calendar date formatted as `YYYY-MM-DD`.
    pub day: String,
    /// Number of non-deleted sessions started on this UTC date.
    pub sessions: u64,
    /// Number of non-deleted sessions on this UTC date with at least one error event.
    pub error_sessions: u64,
}
