use std::time::{SystemTime, UNIX_EPOCH};

use axum::extract::rejection::JsonRejection;
use axum::extract::{DefaultBodyLimit, State};
use axum::http::{Extensions, HeaderMap, Method, StatusCode, header};
use axum::routing::{get, post};
use axum::{Json, Router, middleware};
use serde_json::json;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::trace::TraceLayer;
use trace_core::{
    IdentifyEvent, IngestBatchRequest, KafkaMessage, KafkaTraceBatch, SessionIdentity,
    partition_key_for_session,
};

use crate::{
    AppState, CorsOrigins, IdentifyRequest, IngestError, extract_client_ip,
    rate_limit_middleware, resolve_peer_ip, split_batch,
};

/// Builds the complete Axum [`Router`] with `/v1/trace`, `/v1/identify`, `/healthz`,
/// CORS, body size limits, tracing, and per-IP rate limiting on `/v1/*`.
///
/// # Parameters
/// - `state`: Shared [`AppState`] containing Kafka publisher, config, and rate limiter.
///
/// # Examples
/// ```no_run
/// use std::sync::Arc;
/// use ingest_server::{AppState, IngestConfig, RdkafkaPublisher, build_router};
///
/// let config = IngestConfig::from_env().unwrap();
/// let publisher = Arc::new(RdkafkaPublisher::new(&config.kafka_brokers).unwrap());
/// let app = build_router(AppState::new(publisher, config));
/// ```
pub fn build_router(state: AppState) -> Router {
    let body_limit = state.config.http_max_body_bytes;
    let cors_layer = build_cors_layer(&state.config.cors_origins);

    let v1_routes = Router::new()
        .route("/trace", post(post_trace))
        .route("/identify", post(post_identify))
        // Rate limit ingestion endpoints only so health checks stay observable under load.
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            rate_limit_middleware,
        ));

    Router::new()
        .nest("/v1", v1_routes)
        .route("/healthz", get(healthz))
        .layer(DefaultBodyLimit::max(body_limit))
        .layer(cors_layer)
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

async fn post_trace(
    State(state): State<AppState>,
    headers: HeaderMap,
    extensions: Extensions,
    payload: Result<Json<IngestBatchRequest>, JsonRejection>,
) -> Result<(StatusCode, Json<serde_json::Value>), IngestError> {
    let Json(req) = payload.map_err(map_json_rejection)?;

    if req.events.is_empty() {
        return Err(IngestError::Validation(
            "events must not be empty".to_owned(),
        ));
    }

    let anon_id = req.anon_id.trim().to_owned();
    if anon_id.is_empty() {
        return Err(IngestError::Validation(
            "anon_id must not be empty".to_owned(),
        ));
    }

    let peer_ip = resolve_peer_ip(&extensions);
    let ip_address = extract_client_ip(&headers, peer_ip, &state.config.trusted_proxies);
    let user_agent = resolve_user_agent(req.user_agent, &headers);
    let accepted_events = req.events.len();

    let batch = KafkaTraceBatch {
        session_id: req.session_id,
        identity: SessionIdentity {
            anon_id,
            user_id: req.user_id,
            ip_address,
        },
        url: req.url,
        user_agent,
        events: req.events,
    };

    let chunks = split_batch(batch, state.config.kafka_max_message_bytes)?;
    let chunk_count = chunks.len();
    let partition_key = partition_key_for_session(req.session_id);

    for chunk in chunks {
        state
            .publisher
            .publish(partition_key.clone(), chunk)
            .await?;
    }

    Ok((
        StatusCode::ACCEPTED,
        Json(json!({
            "accepted_events": accepted_events,
            "chunks": chunk_count,
        })),
    ))
}

async fn post_identify(
    State(state): State<AppState>,
    payload: Result<Json<IdentifyRequest>, JsonRejection>,
) -> Result<(StatusCode, Json<serde_json::Value>), IngestError> {
    let Json(req) = payload.map_err(map_json_rejection)?;

    let anon_id = req.anon_id.trim().to_owned();
    if anon_id.is_empty() {
        return Err(IngestError::Validation(
            "anon_id must not be empty".to_owned(),
        ));
    }

    let user_id = req.user_id.trim().to_owned();
    if user_id.is_empty() {
        return Err(IngestError::Validation(
            "user_id must not be empty".to_owned(),
        ));
    }

    let partition_key = req
        .session_id
        .map(partition_key_for_session)
        .unwrap_or_else(|| anon_id.clone());

    let event = IdentifyEvent {
        session_id: req.session_id,
        anon_id,
        user_id,
        timestamp: req.timestamp.unwrap_or_else(current_epoch_ms),
    };

    let encoded = serde_json::to_vec(&KafkaMessage::Identify(event))
        .map_err(|err| IngestError::Internal(err.to_string()))?;

    state.publisher.publish(partition_key, encoded).await?;

    Ok((StatusCode::ACCEPTED, Json(json!({ "status": "accepted" }))))
}

async fn healthz() -> (StatusCode, Json<serde_json::Value>) {
    (StatusCode::OK, Json(json!({ "status": "ok" })))
}

fn build_cors_layer(origins: &CorsOrigins) -> CorsLayer {
    let allow_origin = match origins {
        // navigator.sendBeacon always sends requests with credentials: 'include', which
        // browsers reject when Access-Control-Allow-Origin is '*'; mirroring the Origin
        // header satisfies credentialed preflight/POST checks from arbitrary origins.
        CorsOrigins::Any => AllowOrigin::mirror_request(),
        CorsOrigins::AllowList(values) => AllowOrigin::list(values.clone()),
    };

    CorsLayer::new()
        .allow_origin(allow_origin)
        .allow_credentials(true)
        .allow_methods([Method::POST, Method::GET, Method::OPTIONS])
        .allow_headers([header::CONTENT_TYPE])
}

fn map_json_rejection(rejection: JsonRejection) -> IngestError {
    if rejection.status() == StatusCode::PAYLOAD_TOO_LARGE {
        return IngestError::PayloadTooLarge(rejection.body_text());
    }
    // Map schema/UUID parse errors (Axum default 422) and syntax errors to 400 Bad Request.
    IngestError::Validation(rejection.body_text())
}

fn resolve_user_agent(body_user_agent: Option<String>, headers: &HeaderMap) -> Option<String> {
    if let Some(ua) = body_user_agent.filter(|value| !value.trim().is_empty()) {
        return Some(ua);
    }

    headers
        .get(header::USER_AGENT)
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
}

fn current_epoch_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}
