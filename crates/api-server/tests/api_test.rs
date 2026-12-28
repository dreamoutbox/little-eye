use std::collections::BTreeMap;
use std::net::SocketAddr;
use std::sync::Arc;

use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use chrono::DateTime;
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tokio::sync::Mutex;
use tower::ServiceExt;
use trace_core::HEADER_API_KEY;
use uuid::Uuid;

use api_server::{
    ApiConfig, ApiError, AppState, ConfigError, CorsOrigins, DailyStats, RepoFuture,
    SessionEventsResponse, SessionRepository, SessionSummary, SessionsQuery, SessionsResponse,
    StatsSummaryResponse, build_list_sessions_sql, build_router, build_sessions_source_sql,
};

#[derive(Clone)]
struct MockSession {
    summary: SessionSummary,
    events: Vec<Value>,
    deleted: bool,
}

#[derive(Default)]
struct MockSessionRepository {
    sessions: Mutex<Vec<MockSession>>,
}

impl MockSessionRepository {
    fn with_sessions(sessions: Vec<MockSession>) -> Self {
        Self {
            sessions: Mutex::new(sessions),
        }
    }
}

impl SessionRepository for MockSessionRepository {
    fn list_sessions<'a>(&'a self, query: &'a SessionsQuery) -> RepoFuture<'a, SessionsResponse> {
        Box::pin(async move {
            let guard = self.sessions.lock().await;
            let search_lower = query
                .search
                .as_deref()
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_lowercase);

            let mut matching: Vec<SessionSummary> = guard
                .iter()
                .filter(|item| !item.deleted)
                .filter(|item| match query.from {
                    Some(from) => item.summary.started_at >= from,
                    None => true,
                })
                .filter(|item| match query.to {
                    Some(to) => item.summary.started_at <= to,
                    None => true,
                })
                .filter(|item| match query.has_errors {
                    Some(true) => item.summary.error_count > 0,
                    Some(false) => item.summary.error_count == 0,
                    None => true,
                })
                .filter(|item| match search_lower.as_deref() {
                    Some(term) => matches_search(&item.summary, term),
                    None => true,
                })
                .map(|item| item.summary.clone())
                .collect();

            matching.sort_by(|lhs, rhs| {
                rhs.started_at
                    .cmp(&lhs.started_at)
                    .then_with(|| rhs.session_id.cmp(&lhs.session_id))
            });

            let page = query.page.unwrap_or(1).max(1);
            let page_size = query.page_size.unwrap_or(20).clamp(1, 100);
            let total = matching.len() as u64;
            let offset = (page - 1) as usize * page_size as usize;
            let items = matching
                .into_iter()
                .skip(offset)
                .take(page_size as usize)
                .collect();

            Ok(SessionsResponse {
                items,
                page,
                page_size,
                total,
            })
        })
    }

    fn get_session_events(&self, session_id: Uuid) -> RepoFuture<'_, SessionEventsResponse> {
        Box::pin(async move {
            let guard = self.sessions.lock().await;
            let found = guard
                .iter()
                .find(|item| !item.deleted && item.summary.session_id == session_id)
                .ok_or_else(|| ApiError::NotFound(format!("session {session_id} not found")))?;

            Ok(SessionEventsResponse {
                session_id,
                events: found.events.clone(),
            })
        })
    }

    fn get_stats_summary(&self) -> RepoFuture<'_, StatsSummaryResponse> {
        Box::pin(async move {
            let guard = self.sessions.lock().await;
            let active: Vec<&MockSession> = guard.iter().filter(|item| !item.deleted).collect();

            let total_sessions = active.len() as u64;
            let total_events: u64 = active.iter().map(|item| item.summary.event_count).sum();
            let sessions_with_errors = active
                .iter()
                .filter(|item| item.summary.error_count > 0)
                .count() as u64;

            let error_rate = if total_sessions == 0 {
                0.0
            } else {
                sessions_with_errors as f64 / total_sessions as f64
            };

            let mut by_day: BTreeMap<String, (u64, u64)> = BTreeMap::new();
            for item in active {
                let day = DateTime::from_timestamp_millis(item.summary.started_at)
                    .unwrap()
                    .format("%Y-%m-%d")
                    .to_string();
                let entry = by_day.entry(day).or_insert((0, 0));
                entry.0 += 1;
                if item.summary.error_count > 0 {
                    entry.1 += 1;
                }
            }

            let sessions_per_day = by_day
                .into_iter()
                .map(|(day, (sessions, error_sessions))| DailyStats {
                    day,
                    sessions,
                    error_sessions,
                })
                .collect();

            Ok(StatsSummaryResponse {
                total_sessions,
                total_events,
                sessions_with_errors,
                error_rate,
                sessions_per_day,
            })
        })
    }

    fn delete_session(&self, session_id: Uuid) -> RepoFuture<'_, ()> {
        Box::pin(async move {
            let mut guard = self.sessions.lock().await;
            let target = guard
                .iter_mut()
                .find(|item| !item.deleted && item.summary.session_id == session_id)
                .ok_or_else(|| ApiError::NotFound(format!("session {session_id} not found")))?;
            target.deleted = true;
            Ok(())
        })
    }
}

fn test_config() -> ApiConfig {
    ApiConfig {
        bind_addr: SocketAddr::from(([127, 0, 0, 1], 3002)),
        clickhouse_url: "http://localhost:8123".to_owned(),
        clickhouse_database: "little_eye".to_owned(),
        clickhouse_user: "default".to_owned(),
        clickhouse_password: String::new(),
        api_keys: vec!["primary-secret".to_owned(), "secondary-secret".to_owned()],
        cors_origins: CorsOrigins::parse("http://localhost:5173,http://localhost:3000").unwrap(),
    }
}

fn make_session(
    session_id: Uuid,
    anon_id: &str,
    user_id: Option<&str>,
    started_at: i64,
    event_count: u64,
    error_count: u64,
    events: Vec<Value>,
) -> MockSession {
    MockSession {
        summary: SessionSummary {
            session_id,
            anon_id: anon_id.to_owned(),
            user_id: user_id.map(str::to_owned),
            started_at,
            ended_at: started_at + 1000,
            url: "http://localhost:5173/app".to_owned(),
            user_agent: "test-agent".to_owned(),
            ip_address: "127.0.0.1".to_owned(),
            event_count,
            error_count,
        },
        events,
        deleted: false,
    }
}

async fn send_request(
    app: &axum::Router,
    method: Method,
    uri: &str,
    headers: &[(&str, &str)],
) -> (StatusCode, axum::http::HeaderMap, Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    for (name, value) in headers {
        builder = builder.header(*name, *value);
    }

    let request = builder.body(Body::empty()).unwrap();
    let response = app.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let resp_headers = response.headers().clone();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let json_body: Value = serde_json::from_slice(&bytes).unwrap_or_else(|_| json!({}));
    (status, resp_headers, json_body)
}

#[test]
fn config_defaults_and_api_key_validation() {
    let defaults = ApiConfig::from_lookup(|_| None).unwrap();
    assert_eq!(defaults.bind_addr.to_string(), "0.0.0.0:3002");
    assert_eq!(defaults.clickhouse_url, "http://localhost:8123");
    assert_eq!(defaults.clickhouse_database, "little_eye");
    assert_eq!(defaults.clickhouse_user, "default");
    assert_eq!(defaults.clickhouse_password, "");
    assert_eq!(defaults.api_keys, vec!["dev-api-key-change-me".to_owned()]);
    assert!(matches!(defaults.cors_origins, CorsOrigins::AllowList(_)));

    let multi_keys = ApiConfig::from_lookup(|name| match name {
        "API_KEYS" => Some(" key-1 , key-2 ".to_owned()),
        "CORS_ORIGINS" => Some("*".to_owned()),
        _ => None,
    })
    .unwrap();
    assert_eq!(
        multi_keys.api_keys,
        vec!["key-1".to_owned(), "key-2".to_owned()]
    );
    assert_eq!(multi_keys.cors_origins, CorsOrigins::Any);

    let empty_keys = ApiConfig::from_lookup(|name| match name {
        "API_KEYS" => Some("   ".to_owned()),
        _ => None,
    });
    assert!(matches!(
        empty_keys,
        Err(ConfigError::InvalidValue {
            name: "API_KEYS",
            ..
        })
    ));

    let comma_only_keys = ApiConfig::from_lookup(|name| match name {
        "API_KEYS" => Some(" , , ".to_owned()),
        _ => None,
    });
    assert!(matches!(
        comma_only_keys,
        Err(ConfigError::InvalidValue {
            name: "API_KEYS",
            ..
        })
    ));
}

#[tokio::test]
async fn healthz_is_public_without_api_key() {
    let repo = Arc::new(MockSessionRepository::default());
    let app = build_router(AppState::new(repo), &test_config());

    let (status, _, body) = send_request(&app, Method::GET, "/healthz", &[]).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, json!({ "status": "ok" }));
}

#[tokio::test]
async fn auth_middleware_enforces_api_key_on_v1_routes() {
    let repo = Arc::new(MockSessionRepository::default());
    let app = build_router(AppState::new(repo), &test_config());

    let (status, _, body) = send_request(&app, Method::GET, "/v1/sessions", &[]).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body, json!({ "error": "unauthorized" }));

    let (status, _, body) = send_request(
        &app,
        Method::GET,
        "/v1/sessions",
        &[(HEADER_API_KEY, "wrong-key")],
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body, json!({ "error": "unauthorized" }));

    let (status, _, _) = send_request(&app, Method::GET, "/v1/stats/summary", &[]).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    let missing_id = Uuid::new_v4();
    let (status, _, _) = send_request(
        &app,
        Method::DELETE,
        &format!("/v1/sessions/{missing_id}"),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    let (status, _, body) = send_request(
        &app,
        Method::GET,
        "/v1/sessions",
        &[(HEADER_API_KEY, "secondary-secret")],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["total"], 0);
}

#[tokio::test]
async fn cors_preflight_options_passes_without_api_key() {
    let repo = Arc::new(MockSessionRepository::default());
    let app = build_router(AppState::new(repo), &test_config());

    let (status, headers, _) = send_request(
        &app,
        Method::OPTIONS,
        "/v1/sessions",
        &[
            ("origin", "http://localhost:5173"),
            ("access-control-request-method", "GET"),
            ("access-control-request-headers", "x-api-key"),
        ],
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        headers.get(header::ACCESS_CONTROL_ALLOW_ORIGIN).unwrap(),
        "http://localhost:5173"
    );

    let (del_status, del_headers, _) = send_request(
        &app,
        Method::OPTIONS,
        &format!("/v1/sessions/{}", Uuid::new_v4()),
        &[
            ("origin", "http://localhost:3000"),
            ("access-control-request-method", "DELETE"),
            ("access-control-request-headers", "x-api-key"),
        ],
    )
    .await;

    assert_eq!(del_status, StatusCode::OK);
    assert_eq!(
        del_headers
            .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .unwrap(),
        "http://localhost:3000"
    );
}

#[tokio::test]
async fn list_sessions_pagination_and_filters() {
    let id_1 = Uuid::new_v4();
    let id_2 = Uuid::new_v4();
    let id_3 = Uuid::new_v4();
    let repo = Arc::new(MockSessionRepository::with_sessions(vec![
        make_session(id_1, "anon-1", None, 1_700_000_000_000, 3, 0, vec![]),
        make_session(
            id_2,
            "anon-2",
            Some("user-2"),
            1_700_100_000_000,
            5,
            2,
            vec![],
        ),
        make_session(
            id_3,
            "anon-3",
            Some("user-3"),
            1_700_200_000_000,
            4,
            1,
            vec![],
        ),
    ]));
    let app = build_router(AppState::new(repo), &test_config());
    let auth = [(HEADER_API_KEY, "primary-secret")];

    let (status, _, body) =
        send_request(&app, Method::GET, "/v1/sessions?page=2&page_size=2", &auth).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["page"], 2);
    assert_eq!(body["page_size"], 2);
    assert_eq!(body["total"], 3);
    assert_eq!(body["items"].as_array().unwrap().len(), 1);
    assert_eq!(body["items"][0]["session_id"], id_1.to_string());

    let (status, _, clamped) =
        send_request(&app, Method::GET, "/v1/sessions?page_size=500", &auth).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(clamped["page_size"], 100);

    let (status, _, errors_only) =
        send_request(&app, Method::GET, "/v1/sessions?has_errors=true", &auth).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(errors_only["total"], 2);
    assert_eq!(errors_only["items"][0]["session_id"], id_3.to_string());
    assert_eq!(errors_only["items"][1]["session_id"], id_2.to_string());

    let (status, _, range_filtered) = send_request(
        &app,
        Method::GET,
        "/v1/sessions?from=1700050000000&to=1700150000000",
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(range_filtered["total"], 1);
    assert_eq!(range_filtered["items"][0]["session_id"], id_2.to_string());

    let (status, _, _) = send_request(&app, Method::GET, "/v1/sessions?page=abc", &auth).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let partial_id = &id_2.to_string()[..8];
    let (status, _, by_session) = send_request(
        &app,
        Method::GET,
        &format!("/v1/sessions?search={partial_id}"),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(by_session["total"], 1);
    assert_eq!(by_session["items"][0]["session_id"], id_2.to_string());

    let (status, _, by_user) =
        send_request(&app, Method::GET, "/v1/sessions?search=USER-3", &auth).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(by_user["total"], 1);
    assert_eq!(by_user["items"][0]["session_id"], id_3.to_string());

    let (status, _, by_anon) =
        send_request(&app, Method::GET, "/v1/sessions?search=anon-1", &auth).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(by_anon["total"], 1);
    assert_eq!(by_anon["items"][0]["session_id"], id_1.to_string());
}

fn matches_search(summary: &SessionSummary, term_lower: &str) -> bool {
    if summary
        .session_id
        .to_string()
        .to_lowercase()
        .contains(term_lower)
    {
        return true;
    }
    if summary.anon_id.to_lowercase().contains(term_lower) {
        return true;
    }
    summary
        .user_id
        .as_deref()
        .is_some_and(|user| user.to_lowercase().contains(term_lower))
}

#[tokio::test]
async fn get_session_events_returns_ordered_events_and_not_found() {
    let session_id = Uuid::new_v4();
    let events = vec![
        json!({ "type": 4, "timestamp": 1_700_000_000_000i64 }),
        json!({ "type": 2, "timestamp": 1_700_000_000_100i64 }),
        json!({ "type": 5, "timestamp": 1_700_000_000_200i64, "data": { "tag": "console" } }),
    ];
    let repo = Arc::new(MockSessionRepository::with_sessions(vec![make_session(
        session_id,
        "anon-1",
        Some("user-1"),
        1_700_000_000_000,
        3,
        0,
        events.clone(),
    )]));
    let app = build_router(AppState::new(repo), &test_config());
    let auth = [(HEADER_API_KEY, "primary-secret")];

    let (status, _, body) = send_request(
        &app,
        Method::GET,
        &format!("/v1/sessions/{session_id}/events"),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["session_id"], session_id.to_string());
    assert_eq!(body["events"], Value::Array(events));

    let missing_id = Uuid::new_v4();
    let (status, _, _) = send_request(
        &app,
        Method::GET,
        &format!("/v1/sessions/{missing_id}/events"),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (status, _, _) =
        send_request(&app, Method::GET, "/v1/sessions/not-a-uuid/events", &auth).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn get_stats_summary_aggregates_totals_and_daily_counts() {
    // 2023-11-14T22:13:20Z and 2023-11-15T12:00:00Z
    let day_1_ms = 1_700_000_000_000i64;
    let day_2_ms = 1_700_049_600_000i64;
    let repo = Arc::new(MockSessionRepository::with_sessions(vec![
        make_session(Uuid::new_v4(), "a1", None, day_1_ms, 10, 0, vec![]),
        make_session(Uuid::new_v4(), "a2", None, day_1_ms + 5000, 5, 2, vec![]),
        make_session(Uuid::new_v4(), "a3", None, day_2_ms, 8, 1, vec![]),
    ]));
    let app = build_router(AppState::new(repo), &test_config());
    let auth = [(HEADER_API_KEY, "primary-secret")];

    let (status, _, body) = send_request(&app, Method::GET, "/v1/stats/summary", &auth).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["total_sessions"], 3);
    assert_eq!(body["total_events"], 23);
    assert_eq!(body["sessions_with_errors"], 2);
    let rate = body["error_rate"].as_f64().unwrap();
    assert!((rate - (2.0 / 3.0)).abs() < 1e-9);

    let days = body["sessions_per_day"].as_array().unwrap();
    assert_eq!(days.len(), 2);
    assert_eq!(
        days[0],
        json!({ "day": "2023-11-14", "sessions": 2, "error_sessions": 1 })
    );
    assert_eq!(
        days[1],
        json!({ "day": "2023-11-15", "sessions": 1, "error_sessions": 1 })
    );
}

#[tokio::test]
async fn delete_session_returns_202_and_removes_from_queries() {
    let session_id = Uuid::new_v4();
    let repo = Arc::new(MockSessionRepository::with_sessions(vec![make_session(
        session_id,
        "anon-del",
        None,
        1_700_000_000_000,
        2,
        0,
        vec![json!({ "type": 2 })],
    )]));
    let app = build_router(AppState::new(repo), &test_config());
    let auth = [(HEADER_API_KEY, "primary-secret")];

    let (status, _, body) = send_request(
        &app,
        Method::DELETE,
        &format!("/v1/sessions/{session_id}"),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::ACCEPTED);
    assert_eq!(
        body,
        json!({ "status": "deleted", "session_id": session_id.to_string() })
    );

    let (status, _, list_body) = send_request(&app, Method::GET, "/v1/sessions", &auth).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(list_body["total"], 0);

    let (status, _, _) = send_request(
        &app,
        Method::GET,
        &format!("/v1/sessions/{session_id}/events"),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (status, _, _) = send_request(
        &app,
        Method::DELETE,
        &format!("/v1/sessions/{session_id}"),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[test]
fn list_sessions_sql_prefers_session_user_id_over_anon_identity_fallback() {
    let source = build_sessions_source_sql(
        "max(raw.deleted_at) IS NULL AND sum(raw.event_count) > 0",
        true,
    );
    let list_sql = build_list_sessions_sql(&source);

    assert!(
        list_sql.contains(
            "coalesce(nullIf(s.session_user_id, ''), nullIf(i.identity_user_id, '')) AS user_id"
        ),
        "expected per-session user_id to take precedence over identities fallback: {list_sql}"
    );
    assert!(
        source.contains(
            "positionCaseInsensitive(coalesce(nullIf(s.session_user_id, ''), nullIf(i.identity_user_id, ''), ''), ?) > 0"
        ),
        "expected search WHERE clause to match per-session user_id precedence: {source}"
    );
    assert!(
        source.contains(
            "argMaxIf(raw.user_id, raw.updated_at, raw.user_id IS NOT NULL AND raw.user_id != '') AS session_user_id"
        ),
        "expected non-null argMaxIf for session_user_id: {source}"
    );
    assert!(
        source.contains("minIf(raw.started_at, raw.event_count > 0)"),
        "expected minIf(raw.started_at, raw.event_count > 0) so identify-only rows do not skew started_at"
    );
    assert!(
        source.contains("maxIf(raw.ended_at, raw.event_count > 0)"),
        "expected maxIf(raw.ended_at, raw.event_count > 0) so identify-only rows do not skew ended_at"
    );
    // Ensure inner SELECT never aliases an aggregate with the same name as a raw column
    // (ClickHouse treats SELECT aliases as in-scope within the same SELECT/HAVING -> ILLEGAL_AGGREGATION).
    assert!(
        !source.contains("AS event_count") && !source.contains("AS error_count"),
        "inner SELECT must not shadow raw event_count/error_count columns: {source}"
    );
}
