use std::net::SocketAddr;
use std::num::NonZeroU32;

use trace_core::DEFAULT_KAFKA_MAX_MESSAGE_BYTES;

use crate::{ConfigError, CorsOrigins, TrustedProxyList};

const ENV_BIND_ADDR: &str = "BIND_ADDR";
const ENV_KAFKA_BROKERS: &str = "KAFKA_BROKERS";
const ENV_KAFKA_MAX_MESSAGE_BYTES: &str = "KAFKA_MAX_MESSAGE_BYTES";
const ENV_HTTP_MAX_BODY_BYTES: &str = "HTTP_MAX_BODY_BYTES";
const ENV_TRUSTED_PROXIES: &str = "TRUSTED_PROXIES";
const ENV_RATE_LIMIT_PER_MIN: &str = "RATE_LIMIT_PER_MIN";
const ENV_RATE_LIMIT_BURST: &str = "RATE_LIMIT_BURST";
const ENV_CORS_ORIGINS: &str = "CORS_ORIGINS";

const DEFAULT_BIND_ADDR: &str = "0.0.0.0:3001";
const DEFAULT_KAFKA_BROKERS: &str = "localhost:9092";
const DEFAULT_HTTP_MAX_BODY_BYTES: usize = 10 * 1024 * 1024;
const DEFAULT_RATE_LIMIT_PER_MIN: u32 = 1000;
const DEFAULT_RATE_LIMIT_BURST: u32 = 200;
const DEFAULT_CORS_ORIGINS: &str = "*";

/// Runtime configuration for `ingest-server`, loaded from environment variables.
#[derive(Debug, Clone)]
pub struct IngestConfig {
    /// Socket address to bind the HTTP server on.
    pub bind_addr: SocketAddr,
    /// Comma-separated Kafka bootstrap broker list.
    pub kafka_brokers: String,
    /// Maximum serialized JSON byte budget for each produced Kafka message.
    pub kafka_max_message_bytes: usize,
    /// Maximum incoming HTTP request body size in bytes.
    pub http_max_body_bytes: usize,
    /// Allowlist of reverse-proxy IPs trusted to supply forwarding headers.
    pub trusted_proxies: TrustedProxyList,
    /// Sustained per-IP request quota per minute for `/v1/*` endpoints.
    pub rate_limit_per_min: NonZeroU32,
    /// Maximum burst capacity per IP for `/v1/*` endpoints.
    pub rate_limit_burst: NonZeroU32,
    /// Allowed origins for CORS responses.
    pub cors_origins: CorsOrigins,
}

impl IngestConfig {
    /// Loads [`IngestConfig`] from process environment variables, applying documented defaults.
    ///
    /// # Examples
    /// ```no_run
    /// use ingest_server::IngestConfig;
    ///
    /// let config = IngestConfig::from_env().expect("valid environment config");
    /// println!("Listening on {}", config.bind_addr);
    /// ```
    pub fn from_env() -> Result<Self, ConfigError> {
        Self::from_lookup(|key| std::env::var(key).ok())
    }

    /// Loads [`IngestConfig`] from a custom key lookup closure (useful in tests without mutating env).
    ///
    /// # Parameters
    /// - `lookup`: Closure resolving an environment variable name to an optional string value.
    ///
    /// # Examples
    /// ```
    /// use ingest_server::IngestConfig;
    ///
    /// let config = IngestConfig::from_lookup(|_| None).unwrap();
    /// assert_eq!(config.kafka_brokers, "localhost:9092");
    /// ```
    pub fn from_lookup<F>(lookup: F) -> Result<Self, ConfigError>
    where
        F: Fn(&str) -> Option<String>,
    {
        let bind_raw = non_empty(&lookup, ENV_BIND_ADDR).unwrap_or_else(|| DEFAULT_BIND_ADDR.to_owned());
        let bind_addr = bind_raw.parse::<SocketAddr>().map_err(|err| ConfigError::InvalidValue {
            name: ENV_BIND_ADDR,
            reason: err.to_string(),
        })?;

        let kafka_brokers =
            non_empty(&lookup, ENV_KAFKA_BROKERS).unwrap_or_else(|| DEFAULT_KAFKA_BROKERS.to_owned());

        let kafka_max_message_bytes = parse_usize(
            non_empty(&lookup, ENV_KAFKA_MAX_MESSAGE_BYTES),
            ENV_KAFKA_MAX_MESSAGE_BYTES,
            DEFAULT_KAFKA_MAX_MESSAGE_BYTES,
        )?;
        if kafka_max_message_bytes == 0 {
            return Err(ConfigError::InvalidValue {
                name: ENV_KAFKA_MAX_MESSAGE_BYTES,
                reason: "must be greater than zero".to_owned(),
            });
        }

        let http_max_body_bytes = parse_usize(
            non_empty(&lookup, ENV_HTTP_MAX_BODY_BYTES),
            ENV_HTTP_MAX_BODY_BYTES,
            DEFAULT_HTTP_MAX_BODY_BYTES,
        )?;
        if http_max_body_bytes == 0 {
            return Err(ConfigError::InvalidValue {
                name: ENV_HTTP_MAX_BODY_BYTES,
                reason: "must be greater than zero".to_owned(),
            });
        }

        let trusted_proxies = match non_empty(&lookup, ENV_TRUSTED_PROXIES) {
            Some(raw) => TrustedProxyList::from_csv(&raw)?,
            None => TrustedProxyList::empty(),
        };

        let rate_limit_per_min = parse_non_zero_u32(
            non_empty(&lookup, ENV_RATE_LIMIT_PER_MIN),
            ENV_RATE_LIMIT_PER_MIN,
            DEFAULT_RATE_LIMIT_PER_MIN,
        )?;

        let rate_limit_burst = parse_non_zero_u32(
            non_empty(&lookup, ENV_RATE_LIMIT_BURST),
            ENV_RATE_LIMIT_BURST,
            DEFAULT_RATE_LIMIT_BURST,
        )?;

        let cors_raw = non_empty(&lookup, ENV_CORS_ORIGINS).unwrap_or_else(|| DEFAULT_CORS_ORIGINS.to_owned());
        let cors_origins = CorsOrigins::parse(&cors_raw)?;

        Ok(Self {
            bind_addr,
            kafka_brokers,
            kafka_max_message_bytes,
            http_max_body_bytes,
            trusted_proxies,
            rate_limit_per_min,
            rate_limit_burst,
            cors_origins,
        })
    }
}

fn non_empty<F>(lookup: &F, name: &str) -> Option<String>
where
    F: Fn(&str) -> Option<String>,
{
    lookup(name).filter(|value| !value.trim().is_empty())
}

fn parse_usize(
    raw: Option<String>,
    name: &'static str,
    default_value: usize,
) -> Result<usize, ConfigError> {
    let Some(value) = raw else {
        return Ok(default_value);
    };
    value.trim().parse::<usize>().map_err(|err| ConfigError::InvalidValue {
        name,
        reason: err.to_string(),
    })
}

fn parse_non_zero_u32(
    raw: Option<String>,
    name: &'static str,
    default_value: u32,
) -> Result<NonZeroU32, ConfigError> {
    let parsed = match raw {
        Some(value) => value.trim().parse::<u32>().map_err(|err| ConfigError::InvalidValue {
            name,
            reason: err.to_string(),
        })?,
        None => default_value,
    };

    NonZeroU32::new(parsed).ok_or_else(|| ConfigError::InvalidValue {
        name,
        reason: "must be at least 1".to_owned(),
    })
}
