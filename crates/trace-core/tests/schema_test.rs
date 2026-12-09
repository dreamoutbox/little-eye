use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

use serde_json::json;
use trace_core::{
    DEFAULT_KAFKA_MAX_MESSAGE_BYTES, HEADER_API_KEY, HEADER_FORWARDED_FOR, HEADER_REAL_IP,
    IdentifyEvent, IngestBatchRequest, KafkaMessage, KafkaTraceBatch, SessionIdentity,
    TRACE_EVENTS_PARTITIONS, TRACE_EVENTS_TOPIC, TraceEvent, TraceEventPayload,
    partition_key_for_session,
};
use uuid::Uuid;

fn sample_payload(seq: u64, raw: serde_json::Value) -> TraceEventPayload {
    TraceEventPayload {
        event_id: Uuid::new_v4(),
        timestamp: 1_700_000_000_000 + seq as i64,
        seq,
        raw,
    }
}

#[test]
fn trace_event_round_trips_all_variants() {
    let variants = [
        (
            "snapshot",
            TraceEvent::Snapshot(sample_payload(1, json!({ "type": 2 }))),
        ),
        (
            "mutation",
            TraceEvent::Mutation(sample_payload(2, json!({ "type": 3 }))),
        ),
        (
            "input",
            TraceEvent::Input(sample_payload(3, json!({ "type": 3, "source": 5 }))),
        ),
        (
            "console",
            TraceEvent::Console(sample_payload(
                4,
                json!({ "data": { "payload": { "level": "info", "text": "hello" } } }),
            )),
        ),
        (
            "network",
            TraceEvent::Network(sample_payload(
                5,
                json!({ "data": { "payload": { "status": 200, "ok": true } } }),
            )),
        ),
        (
            "lifecycle",
            TraceEvent::Lifecycle(sample_payload(6, json!({ "event": "pagehide" }))),
        ),
    ];

    for (expected_kind, event) in variants {
        assert_eq!(event.kind_name(), expected_kind);
        assert_eq!(event.payload().timestamp, 1_700_000_000_000 + event.payload().seq as i64);

        let serialized = serde_json::to_value(&event).expect("serialize TraceEvent");
        assert_eq!(serialized.get("kind").and_then(|v| v.as_str()), Some(expected_kind));

        let deserialized: TraceEvent =
            serde_json::from_value(serialized).expect("deserialize TraceEvent");
        assert_eq!(deserialized, event);
    }
}

#[test]
fn trace_event_payload_defaults_omitted_fields() {
    let json_input = json!({
        "kind": "mutation",
        "timestamp": 1_700_000_123_456_i64,
        "raw": { "adds": [] }
    });

    let event: TraceEvent = serde_json::from_value(json_input).expect("deserialize without defaults");
    assert_eq!(event.kind_name(), "mutation");
    assert_eq!(event.payload().seq, 0);
    assert_ne!(event.payload().event_id, Uuid::nil());
}

#[test]
fn trace_event_is_error_detection() {
    let console_error = TraceEvent::Console(sample_payload(
        1,
        json!({ "data": { "payload": { "level": "error" } } }),
    ));
    let console_warn = TraceEvent::Console(sample_payload(
        2,
        json!({ "data": { "payload": { "level": "warn" } } }),
    ));
    let console_missing = TraceEvent::Console(sample_payload(3, json!({})));

    assert!(console_error.is_error());
    assert!(!console_warn.is_error());
    assert!(!console_missing.is_error());

    let net_ok_false = TraceEvent::Network(sample_payload(
        4,
        json!({ "data": { "payload": { "ok": false, "status": 0 } } }),
    ));
    let net_status_500 = TraceEvent::Network(sample_payload(
        5,
        json!({ "data": { "payload": { "status": 500 } } }),
    ));
    let net_status_404 = TraceEvent::Network(sample_payload(
        6,
        json!({ "data": { "payload": { "ok": true, "status": 404 } } }),
    ));
    let net_status_200 = TraceEvent::Network(sample_payload(
        7,
        json!({ "data": { "payload": { "ok": true, "status": 200 } } }),
    ));

    assert!(net_ok_false.is_error());
    assert!(net_status_500.is_error());
    assert!(net_status_404.is_error());
    assert!(!net_status_200.is_error());

    let snapshot = TraceEvent::Snapshot(sample_payload(8, json!({})));
    let mutation = TraceEvent::Mutation(sample_payload(9, json!({})));
    let input = TraceEvent::Input(sample_payload(10, json!({})));
    let lifecycle = TraceEvent::Lifecycle(sample_payload(11, json!({})));

    assert!(!snapshot.is_error());
    assert!(!mutation.is_error());
    assert!(!input.is_error());
    assert!(!lifecycle.is_error());
}

#[test]
fn session_identity_round_trips_ipv4_and_ipv6() {
    let ipv4_identity = SessionIdentity {
        anon_id: "anon-v4".to_string(),
        user_id: None,
        ip_address: IpAddr::V4(Ipv4Addr::new(203, 0, 113, 42)),
    };
    let ipv6_identity = SessionIdentity {
        anon_id: "anon-v6".to_string(),
        user_id: Some("user-42".to_string()),
        ip_address: IpAddr::V6(Ipv6Addr::new(0x2001, 0xdb8, 0, 0, 0, 0, 0, 1)),
    };

    for identity in [ipv4_identity, ipv6_identity] {
        let json = serde_json::to_string(&identity).expect("serialize SessionIdentity");
        let parsed: SessionIdentity =
            serde_json::from_str(&json).expect("deserialize SessionIdentity");
        assert_eq!(parsed, identity);
    }
}

#[test]
fn identify_event_round_trips() {
    let with_session = IdentifyEvent {
        session_id: Some(Uuid::new_v4()),
        anon_id: "anon-1".to_string(),
        user_id: "user-1".to_string(),
        timestamp: 1_700_000_000_123,
    };
    let without_session = IdentifyEvent {
        session_id: None,
        anon_id: "anon-2".to_string(),
        user_id: "user-2".to_string(),
        timestamp: 1_700_000_000_456,
    };

    for event in [with_session, without_session] {
        let json = serde_json::to_string(&event).expect("serialize IdentifyEvent");
        let parsed: IdentifyEvent = serde_json::from_str(&json).expect("deserialize IdentifyEvent");
        assert_eq!(parsed, event);
    }
}

#[test]
fn ingest_batch_request_round_trips() {
    let request = IngestBatchRequest {
        session_id: Uuid::new_v4(),
        anon_id: "anon-abc".to_string(),
        user_id: Some("user-xyz".to_string()),
        url: Some("https://example.com/todos".to_string()),
        user_agent: Some("Mozilla/5.0".to_string()),
        events: vec![
            TraceEvent::Snapshot(sample_payload(1, json!({ "dom": "html" }))),
            TraceEvent::Console(sample_payload(
                2,
                json!({ "data": { "payload": { "level": "error" } } }),
            )),
        ],
    };

    let json = serde_json::to_string(&request).expect("serialize IngestBatchRequest");
    let parsed: IngestBatchRequest =
        serde_json::from_str(&json).expect("deserialize IngestBatchRequest");
    assert_eq!(parsed, request);
}

#[test]
fn kafka_message_round_trips_both_variants() {
    let batch_msg = KafkaMessage::TraceBatch(KafkaTraceBatch {
        session_id: Uuid::new_v4(),
        identity: SessionIdentity {
            anon_id: "anon-kafka".to_string(),
            user_id: None,
            ip_address: IpAddr::V4(Ipv4Addr::LOCALHOST),
        },
        url: Some("https://example.com".to_string()),
        user_agent: None,
        events: vec![TraceEvent::Lifecycle(sample_payload(1, json!({ "state": "open" })))],
    });

    let identify_msg = KafkaMessage::Identify(IdentifyEvent {
        session_id: Some(Uuid::new_v4()),
        anon_id: "anon-kafka".to_string(),
        user_id: "user-kafka".to_string(),
        timestamp: 1_700_000_000_999,
    });

    let batch_val = serde_json::to_value(&batch_msg).expect("serialize TraceBatch");
    assert_eq!(
        batch_val.get("message_type").and_then(|v| v.as_str()),
        Some("trace_batch")
    );
    let parsed_batch: KafkaMessage =
        serde_json::from_value(batch_val).expect("deserialize TraceBatch");
    assert_eq!(parsed_batch, batch_msg);

    let identify_val = serde_json::to_value(&identify_msg).expect("serialize Identify");
    assert_eq!(
        identify_val.get("message_type").and_then(|v| v.as_str()),
        Some("identify")
    );
    let parsed_identify: KafkaMessage =
        serde_json::from_value(identify_val).expect("deserialize Identify");
    assert_eq!(parsed_identify, identify_msg);
}

#[test]
fn constants_and_partition_key_are_consistent() {
    let session_id = Uuid::new_v4();
    assert_eq!(partition_key_for_session(session_id), session_id.to_string());
    assert_eq!(TRACE_EVENTS_TOPIC, "trace-events");
    assert_eq!(TRACE_EVENTS_PARTITIONS, 6);
    assert_eq!(DEFAULT_KAFKA_MAX_MESSAGE_BYTES, 900 * 1024);
    assert_eq!(HEADER_API_KEY, "x-api-key");
    assert_eq!(HEADER_FORWARDED_FOR, "x-forwarded-for");
    assert_eq!(HEADER_REAL_IP, "x-real-ip");
}
