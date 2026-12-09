use std::sync::Arc;

use crate::SessionRepository;

/// Shared application state injected into Axum request handlers.
#[derive(Clone)]
pub struct AppState {
    /// Backing repository serving session queries, aggregates, and deletions.
    pub repository: Arc<dyn SessionRepository>,
}

impl AppState {
    /// Creates a new [`AppState`] wrapping a [`SessionRepository`] implementation.
    ///
    /// # Parameters
    /// - `repository`: Repository instance shared across concurrent HTTP requests.
    ///
    /// # Examples
    /// ```
    /// use std::sync::Arc;
    /// use api_server::{ApiConfig, AppState, ClickHouseSessionRepository};
    ///
    /// let config = ApiConfig::from_lookup(|_| None).unwrap();
    /// let repo = Arc::new(ClickHouseSessionRepository::from_config(&config));
    /// let state = AppState::new(repo);
    /// drop(state);
    /// ```
    pub fn new(repository: Arc<dyn SessionRepository>) -> Self {
        Self { repository }
    }
}
