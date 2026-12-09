use trace_core::{KafkaMessage, KafkaTraceBatch, TraceEvent};

use crate::BatchSplitError;

/// Splits a [`KafkaTraceBatch`] into one or more serialized [`KafkaMessage::TraceBatch`] JSON payloads
/// so each message fits within `max_bytes`.
///
/// Preserves event ordering across chunks and rejects any single event whose wrapped message
/// exceeds `max_bytes` with [`BatchSplitError::SingleEventTooLarge`].
///
/// # Parameters
/// - `batch`: Enriched trace batch whose `events` vector should be chunked.
/// - `max_bytes`: Maximum permitted serialized JSON byte length per Kafka message.
///
/// # Examples
/// ```
/// use std::net::{IpAddr, Ipv4Addr};
/// use serde_json::json;
/// use trace_core::{KafkaTraceBatch, SessionIdentity, TraceEvent, TraceEventPayload};
/// use uuid::Uuid;
/// use ingest_server::split_batch;
///
/// let batch = KafkaTraceBatch {
///     session_id: Uuid::nil(),
///     identity: SessionIdentity {
///         anon_id: "anon-1".to_owned(),
///         user_id: None,
///         ip_address: IpAddr::V4(Ipv4Addr::LOCALHOST),
///     },
///     url: None,
///     user_agent: None,
///     events: vec![TraceEvent::Lifecycle(TraceEventPayload {
///         event_id: Uuid::nil(),
///         timestamp: 1_700_000_000_000,
///         seq: 1,
///         raw: json!({ "state": "load" }),
///     })],
/// };
/// let chunks = split_batch(batch, 64 * 1024).unwrap();
/// assert_eq!(chunks.len(), 1);
/// ```
pub fn split_batch(
    batch: KafkaTraceBatch,
    max_bytes: usize,
) -> Result<Vec<Vec<u8>>, BatchSplitError> {
    if batch.events.is_empty() {
        return Ok(Vec::new());
    }

    let template = KafkaTraceBatch {
        session_id: batch.session_id,
        identity: batch.identity,
        url: batch.url,
        user_agent: batch.user_agent,
        events: Vec::new(),
    };
    let shell_bytes = serde_json::to_vec(&KafkaMessage::TraceBatch(template.clone()))?.len();

    let mut chunks = Vec::new();
    let mut current_events = Vec::new();
    let mut current_len = shell_bytes;

    for (index, event) in batch.events.into_iter().enumerate() {
        let event_len = serde_json::to_vec(&event)?.len();
        let single_message_len = shell_bytes + event_len;
        if single_message_len > max_bytes {
            return Err(BatchSplitError::SingleEventTooLarge {
                index,
                size_bytes: single_message_len,
                max_bytes,
            });
        }

        // JSON array elements after the first add one comma separator byte.
        let separator = usize::from(!current_events.is_empty());
        if !current_events.is_empty() && current_len + separator + event_len > max_bytes {
            let payload = encode_chunk(&template, std::mem::take(&mut current_events))?;
            chunks.push(payload);
            current_len = shell_bytes;
        }

        let next_separator = usize::from(!current_events.is_empty());
        current_len += next_separator + event_len;
        current_events.push(event);
    }

    if !current_events.is_empty() {
        chunks.push(encode_chunk(&template, current_events)?);
    }

    Ok(chunks)
}

fn encode_chunk(
    template: &KafkaTraceBatch,
    events: Vec<TraceEvent>,
) -> Result<Vec<u8>, BatchSplitError> {
    let chunk = KafkaTraceBatch {
        session_id: template.session_id,
        identity: template.identity.clone(),
        url: template.url.clone(),
        user_agent: template.user_agent.clone(),
        events,
    };
    Ok(serde_json::to_vec(&KafkaMessage::TraceBatch(chunk))?)
}
