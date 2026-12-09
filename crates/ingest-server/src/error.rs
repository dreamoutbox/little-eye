use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde_json::json;
use thiserror::Error;

use crate::BatchSplitError;

/// HTTP error type returned by `ingest-server` endpoints and middleware.
#[derive(Debug, Error)]
pub enum IngestError {
    /// Incoming request payload failed structural or semantic validation.
    #[error("validation error: {0}")]
    Validation(String),
    /// Request body or an individual trace event exceeded size limits.
    #[error("payload too large: {0}")]
    PayloadTooLarge(String),
    /// Client IP exceeded the configured request rate quota.
    #[error("rate limit exceeded")]
    RateLimited,
    /// Downstream Kafka producer failed to accept or deliver a message.
    #[error("kafka publish failed: {0}")]
    KafkaPublish(String),
    /// Unexpected internal serialization or server failure.
    #[error("internal server error: {0}")]
    Internal(String),
}

impl IngestError {
    fn status_code(&self) -> StatusCode {
        match self {
            Self::Validation(_) => StatusCode::BAD_REQUEST,
            Self::PayloadTooLarge(_) => StatusCode::PAYLOAD_TOO_LARGE,
            Self::RateLimited => StatusCode::TOO_MANY_REQUESTS,
            Self::KafkaPublish(_) => StatusCode::SERVICE_UNAVAILABLE,
            Self::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }
}

impl IntoResponse for IngestError {
    fn into_response(self) -> Response {
        let status = self.status_code();
        let body = Json(json!({ "error": self.to_string() }));
        (status, body).into_response()
    }
}

impl From<BatchSplitError> for IngestError {
    fn from(err: BatchSplitError) -> Self {
        match err {
            BatchSplitError::SingleEventTooLarge { .. } => Self::PayloadTooLarge(err.to_string()),
            BatchSplitError::Serialization(json_err) => Self::Internal(json_err.to_string()),
        }
    }
}
