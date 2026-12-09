use clickhouse::Row;
use serde::Deserialize;

/// Single-column ClickHouse row holding the raw serialized rrweb JSON event string.
#[derive(Debug, Clone, Row, Deserialize)]
pub(crate) struct EventPayloadRow {
    pub(crate) payload: String,
}
