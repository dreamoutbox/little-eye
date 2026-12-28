use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

use serde_json::json;
use trace_consumer::consumer_loop::flush_until_success_or_shutdown;
use trace_consumer::{BatchBuffer, ClickHouseSink, ConsumerConfig, ConsumerError, FlushFuture};
use trace_core::{
    IdentifyEvent, KafkaMessage, KafkaTraceBatch, SessionIdentity, TraceEvent, TraceEventPayload,
};
use uuid::Uuid;

struct MockClickHouseSink {
    fail_attempts: usize,
    calls: AtomicUsize,
    flushed_event_counts: std::sync::Mutex<Vec<usize>>,
}

impl MockClickHouseSink {
    fn new(fail_attempts: usize) -> Self {
        Self {
            fail_attempts,
            calls: AtomicUsize::new(0),
            flushed_event_counts: std::sync::Mutex::new(Vec::new()),
        }
    }

    fn call_count(&self) -> usize {
        self.calls.load(Ordering::SeqCst)
    }
}

impl ClickHouseSink for MockClickHouseSink {
    fn flush<'a>(&'a self, batch: &'a BatchBuffer) -> FlushFuture<'a> {
        Box::pin(async move {
            let attempt = self.calls.fetch_add(1, Ordering::SeqCst);
            if attempt < self.fail_attempts {
                return Err(ConsumerError::ClickHouse(
                    clickhouse::error::Error::Custom("simulated clickhouse outage".to_owned()),
                ));
            }
            self.flushed_event_counts
                .lock()
                .expect("lock flushed counts")
                .push(batch.trace_events().len());
            Ok(())
        })
    }
}

fn sample_snapshot(event_id: Uuid, timestamp: i64, seq: u64) -> TraceEvent {
    TraceEvent::Snapshot(TraceEventPayload {
        event_id,
        timestamp,
        seq,
        raw: json!({ "type": 2, "data": { "node": "html" } }),
    })
}

fn sample_console_error(event_id: Uuid, timestamp: i64, seq: u64) -> TraceEvent {
    TraceEvent::Console(TraceEventPayload {
        event_id,
        timestamp,
        seq,
        raw: json!({
            "type": 6,
            "data": { "tag": "console", "payload": { "level": "error", "message": "boom" } }
        }),
    })
}

fn sample_network_error(event_id: Uuid, timestamp: i64, seq: u64) -> TraceEvent {
    TraceEvent::Network(TraceEventPayload {
        event_id,
        timestamp,
        seq,
        raw: json!({
            "type": 6,
            "data": { "tag": "network", "payload": { "status": 502, "ok": false } }
        }),
    })
}

#[test]
fn config_defaults_and_overrides() {
    let defaults = ConsumerConfig::from_lookup(|_| None).expect("default config");
    assert_eq!(defaults.kafka_brokers, "localhost:9092");
    assert_eq!(defaults.kafka_group_id, "little-eye-trace-consumer");
    assert_eq!(defaults.clickhouse_url, "http://localhost:8123");
    assert_eq!(defaults.clickhouse_database, "little_eye");
    assert_eq!(defaults.clickhouse_user, "default");
    assert_eq!(defaults.clickhouse_password, "");
    assert_eq!(defaults.batch_max_size, 100);
    assert_eq!(defaults.flush_interval_ms, 2000);
    assert_eq!(defaults.retry_backoff_ms, 1000);

    let env_map = HashMap::from([
        ("KAFKA_BROKERS", "kafka:29092"),
        ("KAFKA_GROUP_ID", "custom-group"),
        ("CLICKHOUSE_URL", "http://clickhouse:8123"),
        ("CLICKHOUSE_DATABASE", "analytics"),
        ("CLICKHOUSE_USER", "writer"),
        ("CLICKHOUSE_PASSWORD", "secret"),
        ("BATCH_MAX_SIZE", "250"),
        ("FLUSH_INTERVAL_MS", "500"),
        ("RETRY_BACKOFF_MS", "250"),
    ]);
    let custom =
        ConsumerConfig::from_lookup(|key| env_map.get(key).map(|v| (*v).to_owned()))
            .expect("custom config");
    assert_eq!(custom.kafka_brokers, "kafka:29092");
    assert_eq!(custom.kafka_group_id, "custom-group");
    assert_eq!(custom.clickhouse_url, "http://clickhouse:8123");
    assert_eq!(custom.clickhouse_database, "analytics");
    assert_eq!(custom.clickhouse_user, "writer");
    assert_eq!(custom.clickhouse_password, "secret");
    assert_eq!(custom.batch_max_size, 250);
    assert_eq!(custom.flush_interval_ms, 500);
    assert_eq!(custom.retry_backoff_ms, 250);

    let zero_batch = ConsumerConfig::from_lookup(|key| {
        if key == "BATCH_MAX_SIZE" {
            Some("0".to_owned())
        } else {
            None
        }
    });
    assert!(zero_batch.is_err());
}

#[test]
fn trace_batch_routes_events_and_aggregates_session_rows() {
    let mut buffer = BatchBuffer::new();
    let session_id = Uuid::new_v4();
    let event_1 = Uuid::new_v4();
    let event_2 = Uuid::new_v4();
    let event_3 = Uuid::new_v4();

    let first_batch = KafkaMessage::TraceBatch(KafkaTraceBatch {
        session_id,
        identity: SessionIdentity {
            anon_id: "anon-abc".to_owned(),
            user_id: None,
            ip_address: IpAddr::V4(Ipv4Addr::new(192, 0, 2, 10)),
        },
        url: Some("https://app.example.com/home".to_owned()),
        user_agent: Some("Mozilla/5.0".to_owned()),
        events: vec![
            sample_snapshot(event_1, 1_733_700_005_000, 1),
            sample_console_error(event_2, 1_733_700_002_000, 2),
        ],
    });

    let second_batch = KafkaMessage::TraceBatch(KafkaTraceBatch {
        session_id,
        identity: SessionIdentity {
            anon_id: "anon-abc".to_owned(),
            user_id: Some("user-99".to_owned()),
            ip_address: IpAddr::V6(Ipv6Addr::LOCALHOST),
        },
        url: Some("https://app.example.com/checkout".to_owned()),
        user_agent: None,
        events: vec![sample_network_error(event_3, 1_733_700_010_000, 3)],
    });

    buffer.push_kafka_message(first_batch).expect("push first batch");
    buffer.push_kafka_message(second_batch).expect("push second batch");

    assert!(!buffer.is_empty());
    assert_eq!(buffer.pending_messages(), 2);
    assert!(buffer.should_flush(2));
    assert!(!buffer.should_flush(3));
    assert!(buffer.identities().is_empty());

    assert_eq!(buffer.trace_events().len(), 3);
    assert_eq!(buffer.trace_events()[0].event_id, event_1);
    assert_eq!(buffer.trace_events()[0].event_type, "snapshot");
    assert_eq!(buffer.trace_events()[0].is_error, 0);
    assert_eq!(buffer.trace_events()[1].event_id, event_2);
    assert_eq!(buffer.trace_events()[1].event_type, "console");
    assert_eq!(buffer.trace_events()[1].is_error, 1);
    assert_eq!(buffer.trace_events()[2].event_id, event_3);
    assert_eq!(buffer.trace_events()[2].event_type, "network");
    assert_eq!(buffer.trace_events()[2].is_error, 1);
    assert_eq!(buffer.trace_events()[2].user_id.as_deref(), Some("user-99"));
    assert_eq!(buffer.trace_events()[2].ip_address, "::1");

    assert_eq!(buffer.sessions().len(), 1);
    let session = buffer.sessions().get(&session_id).expect("aggregated session");
    assert_eq!(session.anon_id, "anon-abc");
    assert_eq!(session.started_at, 1_733_700_002_000);
    assert_eq!(session.ended_at, 1_733_700_010_000);
    assert_eq!(session.event_count, 3);
    assert_eq!(session.error_count, 2);
    assert_eq!(session.user_id.as_deref(), Some("user-99"));
    assert_eq!(session.url, "https://app.example.com/checkout");
    assert_eq!(session.user_agent, "Mozilla/5.0");
    assert_eq!(session.ip_address, "::1");
    assert_eq!(session.deleted_at, None);
    assert!(session.updated_at > 1_700_000_000_000);
}

#[test]
fn identify_without_session_routes_only_to_identities_buffer() {
    let mut buffer = BatchBuffer::new();

    buffer
        .push_kafka_message(KafkaMessage::Identify(IdentifyEvent {
            session_id: None,
            anon_id: "anon-xyz".to_owned(),
            user_id: "user-77".to_owned(),
            timestamp: 1_733_700_123_456,
        }))
        .expect("push identify");

    assert_eq!(buffer.pending_messages(), 1);
    assert!(buffer.trace_events().is_empty());
    assert!(buffer.sessions().is_empty());
    assert_eq!(buffer.identities().len(), 1);
    assert_eq!(buffer.identities()[0].anon_id, "anon-xyz");
    assert_eq!(buffer.identities()[0].user_id, "user-77");
    assert_eq!(buffer.identities()[0].updated_at, 1_733_700_123_456);

    buffer.clear();
    assert!(buffer.is_empty());
    assert_eq!(buffer.pending_messages(), 0);
}

#[test]
fn identify_with_session_records_user_id_on_session_and_merges_with_trace_batches() {
    let mut buffer = BatchBuffer::new();
    let session_only_id = Uuid::new_v4();
    let merged_session_id = Uuid::new_v4();

    // Identify arriving without any buffered trace batch for that session still writes a 0-event
    // session row so per-session user_id is persisted even if the tab closes immediately.
    buffer
        .push_kafka_message(KafkaMessage::Identify(IdentifyEvent {
            session_id: Some(session_only_id),
            anon_id: "anon-shared".to_owned(),
            user_id: "user-a".to_owned(),
            timestamp: 1_733_700_100_000,
        }))
        .expect("push identify for standalone session");

    let standalone = buffer
        .sessions()
        .get(&session_only_id)
        .expect("session row recorded for identify");
    assert_eq!(standalone.anon_id, "anon-shared");
    assert_eq!(standalone.user_id.as_deref(), Some("user-a"));
    assert_eq!(standalone.event_count, 0);
    assert_eq!(standalone.error_count, 0);

    // Identify arriving before a trace batch in the same flush window must not skew started_at/ended_at.
    buffer
        .push_kafka_message(KafkaMessage::Identify(IdentifyEvent {
            session_id: Some(merged_session_id),
            anon_id: "anon-shared".to_owned(),
            user_id: "user-b".to_owned(),
            timestamp: 1_733_700_200_000,
        }))
        .expect("push identify before batch");

    buffer
        .push_kafka_message(KafkaMessage::TraceBatch(KafkaTraceBatch {
            session_id: merged_session_id,
            identity: SessionIdentity {
                anon_id: "anon-shared".to_owned(),
                user_id: None,
                ip_address: IpAddr::V4(Ipv4Addr::LOCALHOST),
            },
            url: Some("https://app.example.com/todos".to_owned()),
            user_agent: Some("TestBrowser".to_owned()),
            events: vec![sample_snapshot(Uuid::new_v4(), 1_733_700_050_000, 1)],
        }))
        .expect("push trace batch after identify");

    let merged = buffer
        .sessions()
        .get(&merged_session_id)
        .expect("merged session row");
    assert_eq!(merged.user_id.as_deref(), Some("user-b"));
    assert_eq!(merged.event_count, 1);
    assert_eq!(merged.started_at, 1_733_700_050_000);
    assert_eq!(merged.ended_at, 1_733_700_050_000);
    assert_eq!(merged.url, "https://app.example.com/todos");
    assert_eq!(merged.user_agent, "TestBrowser");
    assert_eq!(buffer.identities().len(), 2);
}

#[tokio::test]
async fn flush_retries_without_dropping_rows_and_commits_only_after_success() {
    let mut buffer = BatchBuffer::new();
    buffer
        .push_kafka_message(KafkaMessage::TraceBatch(KafkaTraceBatch {
            session_id: Uuid::new_v4(),
            identity: SessionIdentity {
                anon_id: "anon-retry".to_owned(),
                user_id: None,
                ip_address: IpAddr::V4(Ipv4Addr::LOCALHOST),
            },
            url: None,
            user_agent: None,
            events: vec![sample_snapshot(Uuid::new_v4(), 1_733_700_000_000, 1)],
        }))
        .expect("push batch");

    let sink = MockClickHouseSink::new(2);
    let commits = AtomicUsize::new(0);
    let shutdown = std::future::pending::<()>();
    tokio::pin!(shutdown);

    let completed = flush_until_success_or_shutdown(
        &sink,
        &mut buffer,
        Duration::from_millis(5),
        shutdown,
        || {
            // Ensure commit never runs while rows are still un-flushed in buffer.
            assert_eq!(sink.call_count(), 3);
            commits.fetch_add(1, Ordering::SeqCst);
            Ok(())
        },
    )
    .await;

    assert!(completed);
    assert_eq!(sink.call_count(), 3);
    assert_eq!(commits.load(Ordering::SeqCst), 1);
    assert!(buffer.is_empty());
    assert_eq!(buffer.pending_messages(), 0);
    assert_eq!(
        *sink.flushed_event_counts.lock().expect("lock flushed counts"),
        vec![1]
    );
}
