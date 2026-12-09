use std::future::Future;
use std::pin::Pin;

use chrono::Utc;
use clickhouse::Client;
use serde_json::Value;
use uuid::Uuid;

use crate::{
    ApiConfig, ApiError, CountRow, DailyStatsRow, EventPayloadRow, SessionEventsResponse,
    SessionListRow, SessionTombstoneRow, SessionsQuery, SessionsResponse, StatsAggregateRow,
    StatsSummaryResponse,
};

const TABLE_SESSIONS: &str = "sessions";
const DEFAULT_PAGE: u32 = 1;
const DEFAULT_PAGE_SIZE: u32 = 20;
const MIN_PAGE_SIZE: u32 = 1;
const MAX_PAGE_SIZE: u32 = 100;

/// Boxed future returned by [`SessionRepository`] methods without requiring `async_trait`.
pub type RepoFuture<'a, T> = Pin<Box<dyn Future<Output = Result<T, ApiError>> + Send + 'a>>;

/// Query and deletion interface backing `api-server` endpoints.
pub trait SessionRepository: Send + Sync {
    /// Lists non-deleted sessions with resolved `user_id`, pagination, and filters.
    ///
    /// # Parameters
    /// - `query`: Pagination, time-range, and error-presence filters.
    fn list_sessions<'a>(&'a self, query: &'a SessionsQuery) -> RepoFuture<'a, SessionsResponse>;

    /// Fetches ordered rrweb JSON payloads for an active (non-deleted) session.
    ///
    /// # Parameters
    /// - `session_id`: Target session UUID.
    fn get_session_events(&self, session_id: Uuid) -> RepoFuture<'_, SessionEventsResponse>;

    /// Computes global and daily session/error aggregates across non-deleted sessions.
    fn get_stats_summary(&self) -> RepoFuture<'_, StatsSummaryResponse>;

    /// Soft-deletes a session in `sessions` immediately and schedules async purge of `trace_events`.
    ///
    /// # Parameters
    /// - `session_id`: Target session UUID to delete.
    fn delete_session(&self, session_id: Uuid) -> RepoFuture<'_, ()>;
}

/// Production [`SessionRepository`] querying ClickHouse over HTTP RowBinary.
#[derive(Clone)]
pub struct ClickHouseSessionRepository {
    client: Client,
}

impl ClickHouseSessionRepository {
    /// Creates a repository wrapping an existing `clickhouse::Client`.
    ///
    /// # Parameters
    /// - `client`: Initialized `clickhouse::Client` pointing at the target database.
    ///
    /// # Examples
    /// ```
    /// use api_server::{ApiConfig, ClickHouseSessionRepository, build_clickhouse_client};
    ///
    /// let config = ApiConfig::from_lookup(|_| None).unwrap();
    /// let repo = ClickHouseSessionRepository::new(build_clickhouse_client(&config));
    /// drop(repo);
    /// ```
    pub fn new(client: Client) -> Self {
        Self { client }
    }

    /// Creates a repository directly from [`ApiConfig`].
    ///
    /// # Parameters
    /// - `config`: Loaded API server configuration.
    ///
    /// # Examples
    /// ```
    /// use api_server::{ApiConfig, ClickHouseSessionRepository};
    ///
    /// let config = ApiConfig::from_lookup(|_| None).unwrap();
    /// let repo = ClickHouseSessionRepository::from_config(&config);
    /// drop(repo);
    /// ```
    pub fn from_config(config: &ApiConfig) -> Self {
        Self::new(build_clickhouse_client(config))
    }
}

/// Builds a `clickhouse::Client` configured from [`ApiConfig`].
///
/// # Parameters
/// - `config`: Loaded API server configuration specifying URL, database, user, and password.
///
/// # Examples
/// ```
/// use api_server::{ApiConfig, build_clickhouse_client};
///
/// let config = ApiConfig::from_lookup(|_| None).unwrap();
/// let _client = build_clickhouse_client(&config);
/// ```
pub fn build_clickhouse_client(config: &ApiConfig) -> Client {
    let mut client = Client::default()
        .with_url(&config.clickhouse_url)
        .with_database(&config.clickhouse_database)
        .with_user(&config.clickhouse_user);

    if !config.clickhouse_password.is_empty() {
        client = client.with_password(&config.clickhouse_password);
    }

    client
}

impl SessionRepository for ClickHouseSessionRepository {
    fn list_sessions<'a>(&'a self, query: &'a SessionsQuery) -> RepoFuture<'a, SessionsResponse> {
        Box::pin(async move {
            let page = query.page.unwrap_or(DEFAULT_PAGE).max(1);
            let page_size = query
                .page_size
                .unwrap_or(DEFAULT_PAGE_SIZE)
                .clamp(MIN_PAGE_SIZE, MAX_PAGE_SIZE);
            let offset = u64::from(page - 1) * u64::from(page_size);

            let (having_clause, bound_timestamps) = build_sessions_having_clause(query);
            let search_term = normalized_search(query);
            let source_sql = build_sessions_source_sql(&having_clause, search_term.is_some());

            let count_sql = format!("SELECT count() AS count {source_sql}");
            let count_row: CountRow = bind_session_filters(
                self.client.query(&count_sql),
                &bound_timestamps,
                search_term.as_deref(),
            )
            .fetch_one()
            .await?;
            let total = count_row.count;

            if total == 0 {
                return Ok(SessionsResponse {
                    items: Vec::new(),
                    page,
                    page_size,
                    total,
                });
            }

            let list_sql = format!(
                "SELECT \
                     s.session_id AS session_id, \
                     s.anon_id AS anon_id, \
                     coalesce(nullIf(i.identity_user_id, ''), nullIf(s.session_user_id, '')) AS user_id, \
                     s.started_at_ms AS started_at, \
                     s.ended_at_ms AS ended_at, \
                     s.url AS url, \
                     s.user_agent AS user_agent, \
                     s.ip_address AS ip_address, \
                     s.event_count AS event_count, \
                     s.error_count AS error_count \
                 {source_sql} \
                 ORDER BY s.started_at_ms DESC, s.session_id DESC \
                 LIMIT ? OFFSET ?"
            );

            let rows: Vec<SessionListRow> = bind_session_filters(
                self.client.query(&list_sql),
                &bound_timestamps,
                search_term.as_deref(),
            )
            .bind(u64::from(page_size))
            .bind(offset)
            .fetch_all()
            .await?;

            let items = rows.into_iter().map(SessionListRow::into_summary).collect();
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
            ensure_session_active(&self.client, session_id).await?;

            let rows: Vec<EventPayloadRow> = self
                .client
                .query(
                    "SELECT payload \
                     FROM trace_events \
                     WHERE session_id = toUUID(?) \
                     ORDER BY timestamp ASC, seq ASC",
                )
                .bind(session_id.to_string())
                .fetch_all()
                .await?;

            let mut events = Vec::with_capacity(rows.len());
            for row in rows {
                let parsed: Value = serde_json::from_str(&row.payload).map_err(|err| {
                    ApiError::Internal(format!("corrupt event payload JSON: {err}"))
                })?;
                events.push(parsed);
            }

            Ok(SessionEventsResponse { session_id, events })
        })
    }

    fn get_stats_summary(&self) -> RepoFuture<'_, StatsSummaryResponse> {
        Box::pin(async move {
            let totals: StatsAggregateRow = self
                .client
                .query(
                    "SELECT \
                         count() AS total_sessions, \
                         coalesce(sum(total_events), toUInt64(0)) AS total_events, \
                         countIf(total_errors > 0) AS sessions_with_errors \
                     FROM ( \
                         SELECT \
                             session_id, \
                             sum(event_count) AS total_events, \
                             sum(error_count) AS total_errors \
                         FROM sessions \
                         GROUP BY session_id \
                         HAVING max(deleted_at) IS NULL \
                     )",
                )
                .fetch_one()
                .await?;

            let daily_rows: Vec<DailyStatsRow> = self
                .client
                .query(
                    "SELECT \
                         toString(toDate(min_started_at, 'UTC')) AS day, \
                         count() AS sessions, \
                         countIf(total_errors > 0) AS error_sessions \
                     FROM ( \
                         SELECT \
                             session_id, \
                             min(started_at) AS min_started_at, \
                             sum(error_count) AS total_errors \
                         FROM sessions \
                         GROUP BY session_id \
                         HAVING max(deleted_at) IS NULL \
                     ) \
                     GROUP BY day \
                     ORDER BY day ASC",
                )
                .fetch_all()
                .await?;

            let error_rate = if totals.total_sessions == 0 {
                0.0
            } else {
                totals.sessions_with_errors as f64 / totals.total_sessions as f64
            };

            let sessions_per_day = daily_rows
                .into_iter()
                .map(DailyStatsRow::into_daily_stats)
                .collect();

            Ok(StatsSummaryResponse {
                total_sessions: totals.total_sessions,
                total_events: totals.total_events,
                sessions_with_errors: totals.sessions_with_errors,
                error_rate,
                sessions_per_day,
            })
        })
    }

    fn delete_session(&self, session_id: Uuid) -> RepoFuture<'_, ()> {
        Box::pin(async move {
            ensure_session_active(&self.client, session_id).await?;

            // Insert a synchronous tombstone first so listings exclude the session immediately.
            let tombstone = SessionTombstoneRow::new(session_id, current_epoch_ms());
            let mut insert = self.client.insert::<SessionTombstoneRow>(TABLE_SESSIONS)?;
            insert.write(&tombstone).await?;
            insert.end().await?;

            // `session_id` is a validated `Uuid` (hyphenated hex), so interpolation is safe for DDL.
            let mutation_sql =
                format!("ALTER TABLE trace_events DELETE WHERE session_id = '{session_id}'");
            self.client.query(&mutation_sql).execute().await?;

            Ok(())
        })
    }
}

async fn ensure_session_active(client: &Client, session_id: Uuid) -> Result<(), ApiError> {
    let row: CountRow = client
        .query(
            "SELECT count() AS count \
             FROM ( \
                 SELECT session_id \
                 FROM sessions \
                 WHERE session_id = toUUID(?) \
                 GROUP BY session_id \
                 HAVING max(deleted_at) IS NULL \
             )",
        )
        .bind(session_id.to_string())
        .fetch_one()
        .await?;

    if row.count == 0 {
        return Err(ApiError::NotFound(format!(
            "session {session_id} not found"
        )));
    }

    Ok(())
}

fn build_sessions_having_clause(query: &SessionsQuery) -> (String, Vec<i64>) {
    let mut clauses = vec!["max(deleted_at) IS NULL".to_owned()];
    let mut timestamps = Vec::new();

    if let Some(from) = query.from {
        clauses.push("toUnixTimestamp64Milli(min(started_at)) >= ?".to_owned());
        timestamps.push(from);
    }

    if let Some(to) = query.to {
        clauses.push("toUnixTimestamp64Milli(min(started_at)) <= ?".to_owned());
        timestamps.push(to);
    }

    match query.has_errors {
        Some(true) => clauses.push("sum(error_count) > 0".to_owned()),
        Some(false) => clauses.push("sum(error_count) = 0".to_owned()),
        None => {}
    }

    (clauses.join(" AND "), timestamps)
}

fn normalized_search(query: &SessionsQuery) -> Option<String> {
    query
        .search
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
}

fn build_sessions_source_sql(having_clause: &str, has_search: bool) -> String {
    let where_clause = if has_search {
        " WHERE ( \
              positionCaseInsensitive(toString(s.session_id), ?) > 0 \
              OR positionCaseInsensitive(s.anon_id, ?) > 0 \
              OR positionCaseInsensitive(coalesce(nullIf(i.identity_user_id, ''), nullIf(s.session_user_id, ''), ''), ?) > 0 \
          )"
    } else {
        ""
    };

    format!(
        "FROM ( \
             SELECT \
                 session_id, \
                 argMax(anon_id, updated_at) AS anon_id, \
                 argMax(user_id, updated_at) AS session_user_id, \
                 toUnixTimestamp64Milli(min(started_at)) AS started_at_ms, \
                 toUnixTimestamp64Milli(max(ended_at)) AS ended_at_ms, \
                 argMax(url, updated_at) AS url, \
                 argMax(user_agent, updated_at) AS user_agent, \
                 argMax(ip_address, updated_at) AS ip_address, \
                 sum(event_count) AS event_count, \
                 sum(error_count) AS error_count \
             FROM sessions \
             GROUP BY session_id \
             HAVING {having_clause} \
         ) AS s \
         LEFT JOIN ( \
             SELECT anon_id, argMax(user_id, updated_at) AS identity_user_id \
             FROM identities \
             GROUP BY anon_id \
         ) AS i ON s.anon_id = i.anon_id{where_clause}"
    )
}

fn bind_session_filters(
    mut query: clickhouse::query::Query,
    timestamps: &[i64],
    search_term: Option<&str>,
) -> clickhouse::query::Query {
    for &value in timestamps {
        query = query.bind(value);
    }
    if let Some(term) = search_term {
        query = query.bind(term).bind(term).bind(term);
    }
    query
}

fn current_epoch_ms() -> i64 {
    Utc::now().timestamp_millis()
}
