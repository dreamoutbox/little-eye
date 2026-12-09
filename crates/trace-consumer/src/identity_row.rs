use clickhouse::Row;
use serde::Serialize;

/// Row representation for bulk inserts into the `little_eye.identities` ClickHouse table.
#[derive(Debug, Clone, PartialEq, Eq, Row, Serialize)]
pub struct IdentityRow {
    /// Anonymous identifier previously assigned to the browser/device.
    pub anon_id: String,
    /// Authenticated application user identifier.
    pub user_id: String,
    /// Unix epoch timestamp in milliseconds (`DateTime64(3, 'UTC')`) for `ReplacingMergeTree`.
    pub updated_at: i64,
}
