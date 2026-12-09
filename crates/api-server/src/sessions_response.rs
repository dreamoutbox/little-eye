use serde::{Deserialize, Serialize};

use crate::SessionSummary;

/// Paginated response returned by `GET /v1/sessions`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SessionsResponse {
    /// Sessions matching the active query for the requested page.
    pub items: Vec<SessionSummary>,
    /// 1-based page number returned.
    pub page: u32,
    /// Effective page size applied (clamped to `1..=100`).
    pub page_size: u32,
    /// Total number of non-deleted sessions matching the active filters.
    pub total: u64,
}
