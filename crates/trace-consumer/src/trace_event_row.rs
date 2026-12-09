use clickhouse::Row;
use serde::Serialize;
use trace_core::{SessionIdentity, TraceEvent};
use uuid::Uuid;

use crate::ConsumerError;

const FLAG_IS_ERROR: u8 = 1;
const FLAG_NOT_ERROR: u8 = 0;

/// Row representation for bulk inserts into the `little_eye.trace_events` ClickHouse table.
#[derive(Debug, Clone, PartialEq, Eq, Row, Serialize)]
pub struct TraceEventRow {
    /// Unique identifier for the individual trace event.
    #[serde(with = "clickhouse::serde::uuid")]
    pub event_id: Uuid,
    /// Session identifier grouping all events from a single recording session.
    #[serde(with = "clickhouse::serde::uuid")]
    pub session_id: Uuid,
    /// Client-generated anonymous browser identifier.
    pub anon_id: String,
    /// Authenticated user identifier when `identify()` has been called.
    pub user_id: Option<String>,
    /// Client IPv4 or IPv6 address resolved at ingestion.
    pub ip_address: String,
    /// Canonical event kind (`snapshot`, `mutation`, `input`, `console`, `network`, `lifecycle`).
    pub event_type: String,
    /// Per-session monotonic sequence number breaking timestamp ties.
    pub seq: u64,
    /// Unix epoch timestamp in milliseconds (`DateTime64(3, 'UTC')`).
    pub timestamp: i64,
    /// Serialized raw rrweb JSON event payload preserved verbatim for replay.
    pub payload: String,
    /// Error indicator (`1` for console errors or failed network calls, `0` otherwise).
    pub is_error: u8,
}

impl TraceEventRow {
    /// Converts a [`TraceEvent`] and its enclosing session metadata into a [`TraceEventRow`].
    ///
    /// # Parameters
    /// - `session_id`: Session UUID owning this event.
    /// - `identity`: Resolved identity context (`anon_id`, `user_id`, `ip_address`).
    /// - `event`: Individual trace event from the Kafka batch.
    ///
    /// # Examples
    /// ```
    /// use std::net::{IpAddr, Ipv4Addr};
    /// use serde_json::json;
    /// use trace_consumer::TraceEventRow;
    /// use trace_core::{SessionIdentity, TraceEvent, TraceEventPayload};
    /// use uuid::Uuid;
    ///
    /// let event = TraceEvent::Snapshot(TraceEventPayload {
    ///     event_id: Uuid::nil(),
    ///     timestamp: 1_700_000_000_000,
    ///     seq: 1,
    ///     raw: json!({ "type": 2 }),
    /// });
    /// let identity = SessionIdentity {
    ///     anon_id: "anon-1".to_owned(),
    ///     user_id: None,
    ///     ip_address: IpAddr::V4(Ipv4Addr::LOCALHOST),
    /// };
    /// let row = TraceEventRow::from_event(Uuid::nil(), &identity, &event).unwrap();
    /// assert_eq!(row.event_type, "snapshot");
    /// assert_eq!(row.is_error, 0);
    /// ```
    pub fn from_event(
        session_id: Uuid,
        identity: &SessionIdentity,
        event: &TraceEvent,
    ) -> Result<Self, ConsumerError> {
        let inner = event.payload();
        let payload = serde_json::to_string(&inner.raw)?;
        let is_error = if event.is_error() {
            FLAG_IS_ERROR
        } else {
            FLAG_NOT_ERROR
        };

        Ok(Self {
            event_id: inner.event_id,
            session_id,
            anon_id: identity.anon_id.clone(),
            user_id: identity.user_id.clone(),
            ip_address: identity.ip_address.to_string(),
            event_type: event.kind_name().to_owned(),
            seq: inner.seq,
            timestamp: inner.timestamp,
            payload,
            is_error,
        })
    }
}
