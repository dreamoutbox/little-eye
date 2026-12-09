use serde::Deserialize;

/// Query parameters for filtering and paginating `GET /v1/sessions`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
pub struct SessionsQuery {
    /// 1-based page number (defaults to `1`).
    pub page: Option<u32>,
    /// Number of items per page (defaults to `20`, clamped to `1..=100`).
    pub page_size: Option<u32>,
    /// Inclusive lower bound on session `started_at` in Unix epoch milliseconds.
    pub from: Option<i64>,
    /// Inclusive upper bound on session `started_at` in Unix epoch milliseconds.
    pub to: Option<i64>,
    /// Optional filter requiring sessions with (`true`) or without (`false`) errors.
    pub has_errors: Option<bool>,
    /// Case-insensitive substring matched against `session_id`, `anon_id`, or resolved `user_id`.
    pub search: Option<String>,
}
