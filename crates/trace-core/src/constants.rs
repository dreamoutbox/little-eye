use uuid::Uuid;

/// Kafka topic carrying both trace batches and identity alias events.
pub const TRACE_EVENTS_TOPIC: &str = "trace-events";

/// Initial partition count for `TRACE_EVENTS_TOPIC` (divisible by 1, 2, 3, and 6).
pub const TRACE_EVENTS_PARTITIONS: i32 = 6;

/// Safe per-message byte budget leaving headroom below Kafka's 1 MB broker default.
pub const DEFAULT_KAFKA_MAX_MESSAGE_BYTES: usize = 900 * 1024;

/// HTTP header carrying the static API key for dashboard-to-API authentication.
pub const HEADER_API_KEY: &str = "x-api-key";

/// HTTP header set by reverse proxies indicating the originating client IP chain.
pub const HEADER_FORWARDED_FOR: &str = "x-forwarded-for";

/// HTTP header set by single-hop reverse proxies indicating the client IP address.
pub const HEADER_REAL_IP: &str = "x-real-ip";

/// Derives the Kafka partition key for a session so all events for one session
/// land on the same partition in order.
///
/// # Parameters
/// - `session_id`: Unique identifier of the recorded user session.
///
/// # Examples
/// ```
/// use trace_core::partition_key_for_session;
/// use uuid::Uuid;
///
/// let id = Uuid::nil();
/// assert_eq!(
///     partition_key_for_session(id),
///     "00000000-0000-0000-0000-000000000000"
/// );
/// ```
pub fn partition_key_for_session(session_id: Uuid) -> String {
    session_id.to_string()
}
