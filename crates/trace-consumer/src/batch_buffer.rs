use std::collections::HashMap;
use std::time::{SystemTime, UNIX_EPOCH};

use trace_core::{IdentifyEvent, KafkaMessage, KafkaTraceBatch};
use uuid::Uuid;

use crate::{ConsumerError, IdentityRow, SessionRow, TraceEventRow};

/// In-memory accumulator buffering decoded Kafka messages until a size or time flush fires.
///
/// Aggregates `SessionRow` summaries per `session_id` within each flush window while
/// preserving individual `TraceEventRow`s and routing `Identify` messages separately.
#[derive(Debug, Default)]
pub struct BatchBuffer {
    trace_events: Vec<TraceEventRow>,
    sessions: HashMap<Uuid, SessionRow>,
    identities: Vec<IdentityRow>,
    pending_messages: usize,
}

impl BatchBuffer {
    /// Creates an empty [`BatchBuffer`].
    ///
    /// # Examples
    /// ```
    /// use trace_consumer::BatchBuffer;
    ///
    /// let buffer = BatchBuffer::new();
    /// assert!(buffer.is_empty());
    /// ```
    pub fn new() -> Self {
        Self::default()
    }

    /// Decodes a [`KafkaMessage`] into ClickHouse row buffers and increments `pending_messages`.
    ///
    /// # Parameters
    /// - `msg`: Deserialized Kafka envelope (`TraceBatch` or `Identify`).
    ///
    /// # Examples
    /// ```
    /// use trace_consumer::BatchBuffer;
    /// use trace_core::{IdentifyEvent, KafkaMessage};
    ///
    /// let mut buffer = BatchBuffer::new();
    /// buffer
    ///     .push_kafka_message(KafkaMessage::Identify(IdentifyEvent {
    ///         session_id: None,
    ///         anon_id: "anon-1".to_owned(),
    ///         user_id: "user-42".to_owned(),
    ///         timestamp: 1_700_000_000_000,
    ///     }))
    ///     .unwrap();
    /// assert_eq!(buffer.identities().len(), 1);
    /// assert_eq!(buffer.pending_messages(), 1);
    /// ```
    pub fn push_kafka_message(&mut self, msg: KafkaMessage) -> Result<(), ConsumerError> {
        match msg {
            KafkaMessage::TraceBatch(batch) => self.push_trace_batch(batch)?,
            KafkaMessage::Identify(event) => self.push_identify(event),
        }
        self.pending_messages += 1;
        Ok(())
    }

    /// Returns `true` when no rows are buffered across `trace_events`, `sessions`, or `identities`.
    ///
    /// # Examples
    /// ```
    /// use trace_consumer::BatchBuffer;
    ///
    /// assert!(BatchBuffer::new().is_empty());
    /// ```
    pub fn is_empty(&self) -> bool {
        self.trace_events.is_empty() && self.sessions.is_empty() && self.identities.is_empty()
    }

    /// Returns `true` when `pending_messages` has reached or exceeded `max_size`.
    ///
    /// # Parameters
    /// - `max_size`: Configured maximum Kafka messages per flush batch.
    ///
    /// # Examples
    /// ```
    /// use trace_consumer::BatchBuffer;
    ///
    /// let buffer = BatchBuffer::new();
    /// assert!(!buffer.should_flush(10));
    /// ```
    pub fn should_flush(&self, max_size: usize) -> bool {
        self.pending_messages >= max_size
    }

    /// Returns the number of Kafka messages accumulated since the last [`BatchBuffer::clear`].
    pub fn pending_messages(&self) -> usize {
        self.pending_messages
    }

    /// Returns buffered rows destined for `little_eye.trace_events`.
    pub fn trace_events(&self) -> &[TraceEventRow] {
        &self.trace_events
    }

    /// Returns aggregated session summary rows destined for `little_eye.sessions`.
    pub fn sessions(&self) -> &HashMap<Uuid, SessionRow> {
        &self.sessions
    }

    /// Returns buffered alias rows destined for `little_eye.identities`.
    pub fn identities(&self) -> &[IdentityRow] {
        &self.identities
    }

    /// Clears all buffered rows and resets `pending_messages` after a confirmed flush.
    ///
    /// # Examples
    /// ```
    /// use trace_consumer::BatchBuffer;
    ///
    /// let mut buffer = BatchBuffer::new();
    /// buffer.clear();
    /// assert!(buffer.is_empty());
    /// assert_eq!(buffer.pending_messages(), 0);
    /// ```
    pub fn clear(&mut self) {
        self.trace_events.clear();
        self.sessions.clear();
        self.identities.clear();
        self.pending_messages = 0;
    }

    fn push_trace_batch(&mut self, batch: KafkaTraceBatch) -> Result<(), ConsumerError> {
        if batch.events.is_empty() {
            return Ok(());
        }

        let mut min_ts = i64::MAX;
        let mut max_ts = i64::MIN;
        let mut error_count: u64 = 0;

        for event in &batch.events {
            let row = TraceEventRow::from_event(batch.session_id, &batch.identity, event)?;
            min_ts = min_ts.min(row.timestamp);
            max_ts = max_ts.max(row.timestamp);
            if row.is_error != 0 {
                error_count += 1;
            }
            self.trace_events.push(row);
        }

        let event_count = batch.events.len() as u64;
        let updated_at = now_epoch_ms();
        self.upsert_session(
            batch,
            min_ts,
            max_ts,
            event_count,
            error_count,
            updated_at,
        );

        Ok(())
    }

    fn upsert_session(
        &mut self,
        batch: KafkaTraceBatch,
        min_ts: i64,
        max_ts: i64,
        event_count: u64,
        error_count: u64,
        updated_at: i64,
    ) {
        let ip_address = batch.identity.ip_address.to_string();

        if let Some(existing) = self.sessions.get_mut(&batch.session_id) {
            existing.anon_id = batch.identity.anon_id;
            // Replace placeholder timestamps when the buffered row originated from an identify event.
            if existing.event_count == 0 {
                existing.started_at = min_ts;
                existing.ended_at = max_ts;
            } else {
                existing.started_at = existing.started_at.min(min_ts);
                existing.ended_at = existing.ended_at.max(max_ts);
            }
            existing.event_count += event_count;
            existing.error_count += error_count;
            existing.ip_address = ip_address;
            existing.updated_at = updated_at.max(existing.updated_at);
            if let Some(user_id) = batch.identity.user_id {
                existing.user_id = Some(user_id);
            }
            if let Some(url) = batch.url {
                existing.url = url;
            }
            if let Some(user_agent) = batch.user_agent {
                existing.user_agent = user_agent;
            }
            return;
        }

        self.sessions.insert(
            batch.session_id,
            SessionRow {
                session_id: batch.session_id,
                anon_id: batch.identity.anon_id,
                started_at: min_ts,
                ended_at: max_ts,
                user_agent: batch.user_agent.unwrap_or_default(),
                url: batch.url.unwrap_or_default(),
                event_count,
                error_count,
                deleted_at: None,
                user_id: batch.identity.user_id,
                ip_address,
                updated_at,
            },
        );
    }

    fn push_identify(&mut self, event: IdentifyEvent) {
        // Fall back to current wall-clock time if client omitted or zeroed the timestamp.
        let identity_updated_at = if event.timestamp > 0 {
            event.timestamp
        } else {
            now_epoch_ms()
        };

        if let Some(session_id) = event.session_id {
            // Use the consumer's server clock for `sessions.updated_at` so ordering against
            // trace-batch session rows is immune to client clock skew.
            let session_updated_at = now_epoch_ms();
            self.upsert_session_identity(
                session_id,
                &event.anon_id,
                &event.user_id,
                session_updated_at,
            );
        }

        self.identities.push(IdentityRow {
            anon_id: event.anon_id,
            user_id: event.user_id,
            updated_at: identity_updated_at,
        });
    }

    fn upsert_session_identity(
        &mut self,
        session_id: Uuid,
        anon_id: &str,
        user_id: &str,
        updated_at: i64,
    ) {
        if let Some(existing) = self.sessions.get_mut(&session_id) {
            existing.anon_id = anon_id.to_owned();
            existing.user_id = Some(user_id.to_owned());
            existing.updated_at = updated_at.max(existing.updated_at);
            return;
        }

        self.sessions.insert(
            session_id,
            SessionRow {
                session_id,
                anon_id: anon_id.to_owned(),
                started_at: updated_at,
                ended_at: updated_at,
                user_agent: String::new(),
                url: String::new(),
                event_count: 0,
                error_count: 0,
                deleted_at: None,
                user_id: Some(user_id.to_owned()),
                ip_address: String::new(),
                updated_at,
            },
        );
    }
}

/// Returns current Unix epoch time in milliseconds for ClickHouse `DateTime64(3, 'UTC')`.
///
/// # Examples
/// ```
/// use trace_consumer::batch_buffer::now_epoch_ms;
///
/// assert!(now_epoch_ms() > 0);
/// ```
pub fn now_epoch_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}
