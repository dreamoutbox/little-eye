use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::num::NonZeroU32;
use std::sync::Arc;

use axum::body::Body;
use axum::extract::ConnectInfo;
use axum::http::{HeaderMap, HeaderValue, Method, Request, StatusCode, header};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tokio::sync::Mutex;
use tower::ServiceExt;
use trace_core::{
    KafkaMessage, KafkaTraceBatch, SessionIdentity, TraceEvent, TraceEventPayload,
    partition_key_for_session,
};
use uuid::Uuid;

use ingest_server::{
    AppState, BatchSplitError, CorsOrigins, IngestConfig, KafkaPublisher, PublishFuture,
    TrustedProxyList, build_router, extract_client_ip, split_batch,
};

#[derive(Default)]
struct RecordingPublisher {
    messages: Mutex<Vec<(String, Vec<u8>)>>,
}

impl RecordingPublisher {
    async fn take_all(&self) -> Vec<(String, Vec<u8>)> {
        std::mem::take(&mut *self.messages.lock().await)
    }
}

impl KafkaPublisher for RecordingPublisher {
    fn publish(&self, key: String, payload: Vec<u8>) -> PublishFuture<'_> {
        Box::pin(async move {
            self.messages.lock().await.push((key, payload));
            Ok(())
        })
    }
}

fn base_config() -> IngestConfig {
    IngestConfig {
        bind_addr: SocketAddr::from(([127, 0, 0, 1], 3001)),
        kafka_brokers: "localhost:9092".to_owned(),
        kafka_max_message_bytes: 900 * 1024,
        http_max_body_bytes: 10 * 1024 * 1024,
        trusted_proxies: TrustedProxyList::from_csv("127.0.0.1, ::1").unwrap(),
        rate_limit_per_min: NonZeroU32::new(1000).unwrap(),
        rate_limit_burst: NonZeroU32::new(200).unwrap(),
        cors_origins: CorsOrigins::Any,
    }
}

fn sample_event(seq: u64, payload_size: usize) -> TraceEvent {
    let filler = "x".repeat(payload_size);
    TraceEvent::Mutation(TraceEventPayload {
        event_id: Uuid::new_v4(),
        timestamp: 1_700_000_000_000 + seq as i64,
        seq,
        raw: json!({ "data": filler }),
    })
}

async fn send_request(
    app: &axum::Router,
    method: Method,
    uri: &str,
    peer_ip: IpAddr,
    extra_headers: &[(&str, &str)],
    body: Option<String>,
) -> (StatusCode, Value) {
    let mut builder = Request::builder()
        .method(method)
        .uri(uri)
        .header(header::CONTENT_TYPE, "application/json");

    for (name, value) in extra_headers {
        builder = builder.header(*name, *value);
    }

    let body = match body {
        Some(text) => Body::from(text),
        None => Body::empty(),
    };

    let mut request = builder.body(body).unwrap();
    request
        .extensions_mut()
        .insert(ConnectInfo(SocketAddr::new(peer_ip, 45_000)));

    let response = app.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let json_body: Value = serde_json::from_slice(&bytes).unwrap_or_else(|_| json!({}));
    (status, json_body)
}

#[test]
fn client_ip_extraction_trusted_and_untrusted_ipv4_and_ipv6() {
    let trusted = TrustedProxyList::from_csv("127.0.0.1, ::1").unwrap();

    let mut headers_v4 = HeaderMap::new();
    headers_v4.insert(
        "x-forwarded-for",
        HeaderValue::from_static("203.0.113.10, 10.0.0.1"),
    );
    let resolved_v4 =
        extract_client_ip(&headers_v4, IpAddr::V4(Ipv4Addr::LOCALHOST), &trusted);
    assert_eq!(resolved_v4, "203.0.113.10".parse::<IpAddr>().unwrap());

    let mut headers_v6 = HeaderMap::new();
    headers_v6.insert(
        "x-forwarded-for",
        HeaderValue::from_static("2001:db8::42, 2001:db8::1"),
    );
    let resolved_v6 =
        extract_client_ip(&headers_v6, IpAddr::V6(Ipv6Addr::LOCALHOST), &trusted);
    assert_eq!(resolved_v6, "2001:db8::42".parse::<IpAddr>().unwrap());

    let mut headers_real_ip = HeaderMap::new();
    headers_real_ip.insert("x-real-ip", HeaderValue::from_static("198.51.100.77"));
    let resolved_real = extract_client_ip(
        &headers_real_ip,
        IpAddr::V4(Ipv4Addr::LOCALHOST),
        &trusted,
    );
    assert_eq!(resolved_real, "198.51.100.77".parse::<IpAddr>().unwrap());

    // Spoofed headers from an untrusted peer must be ignored.
    let untrusted_peer = "198.51.100.9".parse::<IpAddr>().unwrap();
    let resolved_untrusted = extract_client_ip(&headers_v4, untrusted_peer, &trusted);
    assert_eq!(resolved_untrusted, untrusted_peer);
}

#[test]
fn batch_splitting_chunks_under_limit_and_rejects_oversized_single_event() {
    let session_id = Uuid::new_v4();
    let identity = SessionIdentity {
        anon_id: "anon-split".to_owned(),
        user_id: None,
        ip_address: IpAddr::V4(Ipv4Addr::new(203, 0, 113, 5)),
    };

    let events = vec![
        sample_event(1, 150),
        sample_event(2, 150),
        sample_event(3, 150),
        sample_event(4, 150),
        sample_event(5, 150),
    ];

    let two_event_msg = KafkaMessage::TraceBatch(KafkaTraceBatch {
        session_id,
        identity: identity.clone(),
        url: Some("https://example.com".to_owned()),
        user_agent: Some("test-agent".to_owned()),
        events: events[0..2].to_vec(),
    });
    let max_bytes = serde_json::to_vec(&two_event_msg).unwrap().len();

    let batch = KafkaTraceBatch {
        session_id,
        identity: identity.clone(),
        url: Some("https://example.com".to_owned()),
        user_agent: Some("test-agent".to_owned()),
        events,
    };

    let chunks = split_batch(batch, max_bytes).expect("split into chunks");
    assert_eq!(chunks.len(), 3);

    let mut reassembled_seqs = Vec::new();
    for chunk in chunks {
        assert!(chunk.len() <= max_bytes);
        let decoded: KafkaMessage = serde_json::from_slice(&chunk).unwrap();
        match decoded {
            KafkaMessage::TraceBatch(part) => {
                for ev in part.events {
                    reassembled_seqs.push(ev.payload().seq);
                }
            }
            KafkaMessage::Identify(_) => panic!("unexpected Identify message"),
        }
    }
    assert_eq!(reassembled_seqs, vec![1, 2, 3, 4, 5]);

    let oversized_batch = KafkaTraceBatch {
        session_id,
        identity,
        url: None,
        user_agent: None,
        events: vec![sample_event(1, 500)],
    };
    let err = split_batch(oversized_batch, 300).unwrap_err();
    assert!(matches!(err, BatchSplitError::SingleEventTooLarge { index: 0, .. }));
}

#[tokio::test]
async fn trace_endpoint_validation_and_anonymous_ingest() {
    let publisher = Arc::new(RecordingPublisher::default());
    let mut config = base_config();
    config.kafka_max_message_bytes = 512;
    let app = build_router(AppState::new(publisher.clone(), config));

    let session_id = Uuid::new_v4();
    let payload = json!({
        "session_id": session_id,
        "anon_id": "anon-guest-1",
        "user_id": null,
        "url": "https://app.example.com/todo",
        "events": [
            {
                "kind": "snapshot",
                "timestamp": 1700000000001_i64,
                "seq": 1,
                "raw": { "html": "a" }
            }
        ]
    });

    let (status, body) = send_request(
        &app,
        Method::POST,
        "/v1/trace",
        IpAddr::V4(Ipv4Addr::LOCALHOST),
        &[
            ("x-forwarded-for", "203.0.113.55, 10.0.0.1"),
            ("user-agent", "LittleEyeTest/1.0"),
        ],
        Some(payload.to_string()),
    )
    .await;

    assert_eq!(status, StatusCode::ACCEPTED);
    assert_eq!(body["accepted_events"], 1);
    assert_eq!(body["chunks"], 1);

    let published = publisher.take_all().await;
    assert_eq!(published.len(), 1);
    assert_eq!(published[0].0, partition_key_for_session(session_id));

    let decoded: KafkaMessage = serde_json::from_slice(&published[0].1).unwrap();
    match decoded {
        KafkaMessage::TraceBatch(batch) => {
            assert_eq!(batch.session_id, session_id);
            assert_eq!(batch.identity.anon_id, "anon-guest-1");
            assert_eq!(batch.identity.user_id, None);
            assert_eq!(
                batch.identity.ip_address,
                "203.0.113.55".parse::<IpAddr>().unwrap()
            );
            assert_eq!(batch.user_agent.as_deref(), Some("LittleEyeTest/1.0"));
        }
        KafkaMessage::Identify(_) => panic!("expected TraceBatch"),
    }

    // Empty events -> 400 Bad Request.
    let empty_events = json!({
        "session_id": Uuid::new_v4(),
        "anon_id": "anon-1",
        "events": []
    });
    let (status_empty, _) = send_request(
        &app,
        Method::POST,
        "/v1/trace",
        IpAddr::V4(Ipv4Addr::LOCALHOST),
        &[],
        Some(empty_events.to_string()),
    )
    .await;
    assert_eq!(status_empty, StatusCode::BAD_REQUEST);

    // Invalid UUID -> 400 Bad Request.
    let invalid_uuid = json!({
        "session_id": "not-a-uuid",
        "anon_id": "anon-1",
        "events": [sample_event(1, 10)]
    });
    let (status_uuid, _) = send_request(
        &app,
        Method::POST,
        "/v1/trace",
        IpAddr::V4(Ipv4Addr::LOCALHOST),
        &[],
        Some(invalid_uuid.to_string()),
    )
    .await;
    assert_eq!(status_uuid, StatusCode::BAD_REQUEST);

    // Oversized single event -> 413 Payload Too Large.
    let oversized_event = json!({
        "session_id": Uuid::new_v4(),
        "anon_id": "anon-1",
        "events": [sample_event(1, 2000)]
    });
    let (status_413, _) = send_request(
        &app,
        Method::POST,
        "/v1/trace",
        IpAddr::V4(Ipv4Addr::LOCALHOST),
        &[],
        Some(oversized_event.to_string()),
    )
    .await;
    assert_eq!(status_413, StatusCode::PAYLOAD_TOO_LARGE);
}

#[tokio::test]
async fn identify_endpoint_publishes_alias_and_healthz_succeeds() {
    let publisher = Arc::new(RecordingPublisher::default());
    let app = build_router(AppState::new(publisher.clone(), base_config()));

    let identify_payload = json!({
        "anon_id": "anon-abc",
        "user_id": "user-123"
    });
    let (status, _) = send_request(
        &app,
        Method::POST,
        "/v1/identify",
        IpAddr::V4(Ipv4Addr::LOCALHOST),
        &[],
        Some(identify_payload.to_string()),
    )
    .await;
    assert_eq!(status, StatusCode::ACCEPTED);

    let published = publisher.take_all().await;
    assert_eq!(published.len(), 1);
    assert_eq!(published[0].0, "anon-abc");

    let decoded: KafkaMessage = serde_json::from_slice(&published[0].1).unwrap();
    match decoded {
        KafkaMessage::Identify(event) => {
            assert_eq!(event.session_id, None);
            assert_eq!(event.anon_id, "anon-abc");
            assert_eq!(event.user_id, "user-123");
            assert!(event.timestamp > 0);
        }
        KafkaMessage::TraceBatch(_) => panic!("expected Identify"),
    }

    let (health_status, health_body) = send_request(
        &app,
        Method::GET,
        "/healthz",
        IpAddr::V4(Ipv4Addr::LOCALHOST),
        &[],
        None,
    )
    .await;
    assert_eq!(health_status, StatusCode::OK);
    assert_eq!(health_body["status"], "ok");
}

#[tokio::test]
async fn rate_limiting_blocks_exceeding_ip_without_affecting_other_ips() {
    let publisher = Arc::new(RecordingPublisher::default());
    let mut config = base_config();
    config.rate_limit_per_min = NonZeroU32::new(60).unwrap();
    config.rate_limit_burst = NonZeroU32::new(3).unwrap();
    let app = build_router(AppState::new(publisher, config));

    let valid_body = json!({
        "session_id": Uuid::new_v4(),
        "anon_id": "anon-rate",
        "events": [sample_event(1, 16)]
    })
    .to_string();

    for attempt in 0..3 {
        let (status, _) = send_request(
            &app,
            Method::POST,
            "/v1/trace",
            IpAddr::V4(Ipv4Addr::LOCALHOST),
            &[("x-forwarded-for", "203.0.113.10")],
            Some(valid_body.clone()),
        )
        .await;
        assert_eq!(status, StatusCode::ACCEPTED, "attempt {attempt} should succeed");
    }

    let (limited_status, _) = send_request(
        &app,
        Method::POST,
        "/v1/trace",
        IpAddr::V4(Ipv4Addr::LOCALHOST),
        &[("x-forwarded-for", "203.0.113.10")],
        Some(valid_body.clone()),
    )
    .await;
    assert_eq!(limited_status, StatusCode::TOO_MANY_REQUESTS);

    // A different client IP behind the same trusted proxy keeps its own independent quota.
    let (other_status, _) = send_request(
        &app,
        Method::POST,
        "/v1/trace",
        IpAddr::V4(Ipv4Addr::LOCALHOST),
        &[("x-forwarded-for", "203.0.113.11")],
        Some(valid_body),
    )
    .await;
    assert_eq!(other_status, StatusCode::ACCEPTED);

    // Health checks remain unblocked even for a rate-limited IP.
    let (health_status, _) = send_request(
        &app,
        Method::GET,
        "/healthz",
        IpAddr::V4(Ipv4Addr::LOCALHOST),
        &[("x-forwarded-for", "203.0.113.10")],
        None,
    )
    .await;
    assert_eq!(health_status, StatusCode::OK);
}

#[tokio::test]
async fn cors_echoes_origin_and_allows_credentials_for_send_beacon() {
    let publisher = Arc::new(RecordingPublisher::default());
    let app = build_router(AppState::new(publisher, base_config()));

    let preflight = Request::builder()
        .method(Method::OPTIONS)
        .uri("/v1/trace")
        .header(header::ORIGIN, "http://localhost:5175")
        .header(header::ACCESS_CONTROL_REQUEST_METHOD, "POST")
        .header(header::ACCESS_CONTROL_REQUEST_HEADERS, "content-type")
        .body(Body::empty())
        .unwrap();

    let preflight_res = app.clone().oneshot(preflight).await.unwrap();
    assert_eq!(preflight_res.status(), StatusCode::OK);
    assert_eq!(
        preflight_res
            .headers()
            .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .and_then(|v| v.to_str().ok()),
        Some("http://localhost:5175")
    );
    assert_eq!(
        preflight_res
            .headers()
            .get(header::ACCESS_CONTROL_ALLOW_CREDENTIALS)
            .and_then(|v| v.to_str().ok()),
        Some("true")
    );

    let post_body = json!({
        "session_id": Uuid::new_v4(),
        "anon_id": "anon-cors",
        "events": [sample_event(1, 16)]
    })
    .to_string();

    let mut post_req = Request::builder()
        .method(Method::POST)
        .uri("/v1/trace")
        .header(header::ORIGIN, "http://localhost:5175")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(post_body))
        .unwrap();
    post_req
        .extensions_mut()
        .insert(ConnectInfo(SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 45_001)));

    let post_res = app.oneshot(post_req).await.unwrap();
    assert_eq!(post_res.status(), StatusCode::ACCEPTED);
    assert_eq!(
        post_res
            .headers()
            .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .and_then(|v| v.to_str().ok()),
        Some("http://localhost:5175")
    );
    assert_eq!(
        post_res
            .headers()
            .get(header::ACCESS_CONTROL_ALLOW_CREDENTIALS)
            .and_then(|v| v.to_str().ok()),
        Some("true")
    );
}
