use std::net::SocketAddr;

use axum::http::StatusCode;
use axum::routing::get;
use axum::{Json, Router};
use serde_json::{Value, json};
use tokio::net::TcpListener;
use tokio::signal;
use tracing::{error, info};
use tracing_subscriber::EnvFilter;

const ENV_BIND_ADDR: &str = "BIND_ADDR";
const DEFAULT_BIND_ADDR: &str = "0.0.0.0:3002";
const DEFAULT_LOG_FILTER: &str = "info";
const HEALTH_STATUS_KEY: &str = "status";
const HEALTH_STATUS_OK: &str = "ok";

#[tokio::main]
async fn main() {
    init_tracing();

    let bind_addr = match resolve_bind_addr(|key| std::env::var(key).ok()) {
        Ok(addr) => addr,
        Err(err) => {
            error!(error = %err, "failed to parse api-server bind address");
            std::process::exit(1);
        }
    };

    let app = build_router();
    let listener = match TcpListener::bind(bind_addr).await {
        Ok(listener) => listener,
        Err(err) => {
            error!(error = %err, addr = %bind_addr, "failed to bind TCP listener");
            std::process::exit(1);
        }
    };

    info!(addr = %bind_addr, "api-server listening");

    if let Err(err) = axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
    {
        error!(error = %err, "api-server terminated with error");
        std::process::exit(1);
    }
}

/// Resolves the socket address for `api-server` from `BIND_ADDR`, falling back to `0.0.0.0:3002`.
///
/// # Parameters
/// - `lookup`: Closure resolving an environment variable name to an optional string value.
///
/// # Examples
/// ```ignore
/// let addr = resolve_bind_addr(|_| None).unwrap();
/// assert_eq!(addr.to_string(), "0.0.0.0:3002");
/// ```
fn resolve_bind_addr<F>(lookup: F) -> Result<SocketAddr, std::net::AddrParseError>
where
    F: Fn(&str) -> Option<String>,
{
    let raw = lookup(ENV_BIND_ADDR)
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_BIND_ADDR.to_owned());
    raw.trim().parse::<SocketAddr>()
}

/// Builds the Axum router with the `/healthz` liveness endpoint.
///
/// # Examples
/// ```ignore
/// let router = build_router();
/// ```
fn build_router() -> Router {
    Router::new().route("/healthz", get(healthz))
}

/// Responds with HTTP 200 and a JSON status payload for container health probes.
///
/// # Examples
/// ```ignore
/// let (status, body) = healthz().await;
/// assert_eq!(status, StatusCode::OK);
/// ```
async fn healthz() -> (StatusCode, Json<Value>) {
    (
        StatusCode::OK,
        Json(json!({ HEALTH_STATUS_KEY: HEALTH_STATUS_OK })),
    )
}

/// Initializes structured JSON logging using `RUST_LOG`, defaulting to `info`.
///
/// # Examples
/// ```ignore
/// init_tracing();
/// ```
fn init_tracing() {
    let filter =
        EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new(DEFAULT_LOG_FILTER));
    tracing_subscriber::fmt()
        .with_env_filter(filter)
        .json()
        .init();
}

/// Waits for `SIGINT` (Ctrl+C) or `SIGTERM` so the server drains in-flight requests cleanly.
///
/// # Examples
/// ```ignore
/// axum::serve(listener, app).with_graceful_shutdown(shutdown_signal()).await?;
/// ```
async fn shutdown_signal() {
    let ctrl_c = async {
        if let Err(err) = signal::ctrl_c().await {
            error!(error = %err, "failed to install Ctrl+C handler");
        }
    };

    #[cfg(unix)]
    let terminate = async {
        match signal::unix::signal(signal::unix::SignalKind::terminate()) {
            Ok(mut sigterm) => {
                sigterm.recv().await;
            }
            Err(err) => {
                error!(error = %err, "failed to install SIGTERM handler");
            }
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }

    info!("shutdown signal received, draining connections");
}
