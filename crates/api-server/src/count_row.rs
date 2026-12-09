use clickhouse::Row;
use serde::Deserialize;

/// Single-column ClickHouse row holding an integer `count()` aggregate.
#[derive(Debug, Clone, Row, Deserialize)]
pub(crate) struct CountRow {
    pub(crate) count: u64,
}
