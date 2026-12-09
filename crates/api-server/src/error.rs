use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde_json::json;
use thiserror::Error;
use tracing::error;

/// HTTP error type returned by `api-server` endpoints and middleware.
#[derive(Debug, Error)]
pub enum ApiError {
    /// Request lacked a valid `X-API-Key` header.
    #[error("unauthorized")]
    Unauthorized,
    /// Requested resource (such as a session) does not exist or has been deleted.
    #[error("not found: {0}")]
    NotFound(String),
    /// Request path, query parameter, or input payload failed validation.
    #[error("bad request: {0}")]
    BadRequest(String),
    /// Unexpected database, serialization, or internal server failure.
    #[error("internal server error: {0}")]
    Internal(String),
}

impl ApiError {
    fn status_code(&self) -> StatusCode {
        match self {
            Self::Unauthorized => StatusCode::UNAUTHORIZED,
            Self::NotFound(_) => StatusCode::NOT_FOUND,
            Self::BadRequest(_) => StatusCode::BAD_REQUEST,
            Self::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let status = self.status_code();
        if let Self::Internal(ref detail) = self {
            error!(error = %detail, "api-server internal error");
        }
        let body = Json(json!({ "error": self.to_string() }));
        (status, body).into_response()
    }
}

impl From<clickhouse::error::Error> for ApiError {
    fn from(err: clickhouse::error::Error) -> Self {
        Self::Internal(err.to_string())
    }
}
