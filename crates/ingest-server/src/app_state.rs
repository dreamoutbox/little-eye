use std::sync::Arc;

use crate::{IngestConfig, IpRateLimiter, KafkaPublisher};

/// Shared application state injected into Axum handlers and rate-limiting middleware.
#[derive(Clone)]
pub struct AppState {
    /// Kafka message publisher used by ingestion routes.
    pub publisher: Arc<dyn KafkaPublisher>,
    /// Loaded server configuration.
    pub config: IngestConfig,
    /// Per-IP rate limiter applied to `/v1/*` routes.
    pub rate_limiter: IpRateLimiter,
}

impl AppState {
    /// Builds an [`AppState`] from a Kafka publisher and [`IngestConfig`], initializing
    /// the [`IpRateLimiter`] from the configured quotas.
    ///
    /// # Parameters
    /// - `publisher`: Kafka publisher implementation.
    /// - `config`: Validated server configuration.
    ///
    /// # Examples
    /// ```no_run
    /// use std::sync::Arc;
    /// use ingest_server::{AppState, IngestConfig, RdkafkaPublisher};
    ///
    /// let config = IngestConfig::from_env().unwrap();
    /// let publisher = Arc::new(RdkafkaPublisher::new(&config.kafka_brokers).unwrap());
    /// let state = AppState::new(publisher, config);
    /// ```
    pub fn new(publisher: Arc<dyn KafkaPublisher>, config: IngestConfig) -> Self {
        let rate_limiter = IpRateLimiter::new(config.rate_limit_per_min, config.rate_limit_burst);
        Self {
            publisher,
            config,
            rate_limiter,
        }
    }
}
