use axum::extract::rejection::{PathRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use axum::http::{HeaderName, Method, StatusCode, header};
use axum::routing::{delete, get};
use axum::{Json, Router};
use serde_json::{Value, json};
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::trace::TraceLayer;
use trace_core::HEADER_API_KEY;
use uuid::Uuid;

use crate::{
    ApiConfig, ApiError, ApiKeyLayer, AppState, CorsOrigins, SessionEventsResponse, SessionsQuery,
    SessionsResponse, StatsSummaryResponse,
};

const HEALTH_STATUS_KEY: &str = "status";
const HEALTH_STATUS_OK: &str = "ok";
const DELETE_STATUS_DELETED: &str = "deleted";

/// Builds the complete Axum [`Router`] for `api-server` with public `/healthz`,
/// API-key protected `/v1/*` routes, and outer CORS + HTTP tracing layers.
///
/// # Parameters
/// - `state`: Shared [`AppState`] holding the [`SessionRepository`](crate::SessionRepository).
/// - `config`: Loaded [`ApiConfig`] specifying API keys and allowed CORS origins.
///
/// # Examples
/// ```
/// use std::sync::Arc;
/// use api_server::{ApiConfig, AppState, ClickHouseSessionRepository, build_router};
///
/// let config = ApiConfig::from_lookup(|_| None).unwrap();
/// let repo = Arc::new(ClickHouseSessionRepository::from_config(&config));
/// let app = build_router(AppState::new(repo), &config);
/// drop(app);
/// ```
pub fn build_router(state: AppState, config: &ApiConfig) -> Router {
    let cors_layer = build_cors_layer(&config.cors_origins);
    let auth_layer = ApiKeyLayer::new(config.api_keys.clone());

    let v1_routes = Router::new()
        .route("/sessions", get(list_sessions))
        .route("/sessions/{id}/events", get(get_session_events))
        .route("/stats/summary", get(get_stats_summary))
        .route("/sessions/{id}", delete(delete_session))
        .route_layer(auth_layer);

    Router::new()
        .nest("/v1", v1_routes)
        .route("/healthz", get(healthz))
        // Keep CORS outside `/v1` auth so `OPTIONS` preflight requests succeed without `X-API-Key`.
        .layer(cors_layer)
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

async fn healthz() -> (StatusCode, Json<Value>) {
    (
        StatusCode::OK,
        Json(json!({ HEALTH_STATUS_KEY: HEALTH_STATUS_OK })),
    )
}

async fn list_sessions(
    State(state): State<AppState>,
    query: Result<Query<SessionsQuery>, QueryRejection>,
) -> Result<(StatusCode, Json<SessionsResponse>), ApiError> {
    let Query(params) = query.map_err(|err| ApiError::BadRequest(err.body_text()))?;
    let response = state.repository.list_sessions(&params).await?;
    Ok((StatusCode::OK, Json(response)))
}

async fn get_session_events(
    State(state): State<AppState>,
    session_id: Result<Path<Uuid>, PathRejection>,
) -> Result<(StatusCode, Json<SessionEventsResponse>), ApiError> {
    let Path(id) = session_id.map_err(|err| ApiError::BadRequest(err.body_text()))?;
    let response = state.repository.get_session_events(id).await?;
    Ok((StatusCode::OK, Json(response)))
}

async fn get_stats_summary(
    State(state): State<AppState>,
) -> Result<(StatusCode, Json<StatsSummaryResponse>), ApiError> {
    let response = state.repository.get_stats_summary().await?;
    Ok((StatusCode::OK, Json(response)))
}

async fn delete_session(
    State(state): State<AppState>,
    session_id: Result<Path<Uuid>, PathRejection>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let Path(id) = session_id.map_err(|err| ApiError::BadRequest(err.body_text()))?;
    state.repository.delete_session(id).await?;
    Ok((
        StatusCode::ACCEPTED,
        Json(json!({
            "status": DELETE_STATUS_DELETED,
            "session_id": id,
        })),
    ))
}

fn build_cors_layer(origins: &CorsOrigins) -> CorsLayer {
    let allow_origin = match origins {
        CorsOrigins::Any => AllowOrigin::any(),
        CorsOrigins::AllowList(values) => AllowOrigin::list(values.clone()),
    };

    CorsLayer::new()
        .allow_origin(allow_origin)
        .allow_methods([Method::GET, Method::DELETE, Method::OPTIONS])
        .allow_headers([
            header::CONTENT_TYPE,
            HeaderName::from_static(HEADER_API_KEY),
        ])
}
