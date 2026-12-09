use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::task::{Context, Poll};

use axum::http::Request;
use axum::response::{IntoResponse, Response};
use tower::{Layer, Service};
use trace_core::HEADER_API_KEY;

use crate::ApiError;

/// Tower [`Layer`] enforcing static `X-API-Key` authentication on wrapped routes.
#[derive(Debug, Clone)]
pub struct ApiKeyLayer {
    keys: Arc<[String]>,
}

impl ApiKeyLayer {
    /// Creates a new [`ApiKeyLayer`] accepting any key in `keys`.
    ///
    /// # Parameters
    /// - `keys`: Non-empty list of valid API key secrets.
    ///
    /// # Examples
    /// ```
    /// use api_server::ApiKeyLayer;
    ///
    /// let layer = ApiKeyLayer::new(vec!["dev-api-key-change-me".to_owned()]);
    /// drop(layer);
    /// ```
    pub fn new(keys: Vec<String>) -> Self {
        Self {
            keys: Arc::from(keys),
        }
    }
}

impl<S> Layer<S> for ApiKeyLayer {
    type Service = ApiKeyService<S>;

    fn layer(&self, inner: S) -> Self::Service {
        ApiKeyService {
            inner,
            keys: Arc::clone(&self.keys),
        }
    }
}

/// Tower [`Service`] validating the `X-API-Key` header before forwarding to the inner service.
#[derive(Debug, Clone)]
pub struct ApiKeyService<S> {
    inner: S,
    keys: Arc<[String]>,
}

impl<S, ReqBody> Service<Request<ReqBody>> for ApiKeyService<S>
where
    S: Service<Request<ReqBody>, Response = Response> + Clone + Send + 'static,
    S::Future: Send + 'static,
    ReqBody: Send + 'static,
{
    type Response = Response;
    type Error = S::Error;
    type Future = Pin<Box<dyn Future<Output = Result<Self::Response, Self::Error>> + Send>>;

    fn poll_ready(&mut self, cx: &mut Context<'_>) -> Poll<Result<(), Self::Error>> {
        self.inner.poll_ready(cx)
    }

    fn call(&mut self, request: Request<ReqBody>) -> Self::Future {
        let provided = request
            .headers()
            .get(HEADER_API_KEY)
            .and_then(|value| value.to_str().ok());

        let is_authorized = match provided {
            Some(candidate) => is_valid_api_key(candidate, &self.keys),
            None => false,
        };

        if !is_authorized {
            return Box::pin(async move { Ok(ApiError::Unauthorized.into_response()) });
        }

        let fut = self.inner.call(request);
        Box::pin(fut)
    }
}

fn is_valid_api_key(candidate: &str, keys: &[String]) -> bool {
    let candidate_bytes = candidate.as_bytes();
    let mut matched = false;
    // Compare against every configured key without short-circuiting on byte mismatch.
    for key in keys {
        matched |= constant_time_eq(candidate_bytes, key.as_bytes());
    }
    matched
}

fn constant_time_eq(lhs: &[u8], rhs: &[u8]) -> bool {
    if lhs.len() != rhs.len() {
        return false;
    }

    let mut diff: u8 = 0;
    for (left_byte, right_byte) in lhs.iter().zip(rhs.iter()) {
        diff |= left_byte ^ right_byte;
    }
    diff == 0
}
