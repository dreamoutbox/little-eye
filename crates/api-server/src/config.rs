use std::net::SocketAddr;

use crate::{ConfigError, CorsOrigins};

const ENV_BIND_ADDR: &str = "BIND_ADDR";
const ENV_CLICKHOUSE_URL: &str = "CLICKHOUSE_URL";
const ENV_CLICKHOUSE_DATABASE: &str = "CLICKHOUSE_DATABASE";
const ENV_CLICKHOUSE_USER: &str = "CLICKHOUSE_USER";
const ENV_CLICKHOUSE_PASSWORD: &str = "CLICKHOUSE_PASSWORD";
const ENV_API_KEYS: &str = "API_KEYS";
const ENV_CORS_ORIGINS: &str = "CORS_ORIGINS";

const DEFAULT_BIND_ADDR: &str = "0.0.0.0:3002";
const DEFAULT_CLICKHOUSE_URL: &str = "http://localhost:8123";
const DEFAULT_CLICKHOUSE_DATABASE: &str = "little_eye";
const DEFAULT_CLICKHOUSE_USER: &str = "default";
const DEFAULT_CLICKHOUSE_PASSWORD: &str = "";
const DEFAULT_API_KEY: &str = "dev-api-key-change-me";
const DEFAULT_CORS_ORIGINS: &str = "http://localhost:5173,http://localhost:3000";

/// Runtime configuration for `api-server`, loaded from environment variables.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ApiConfig {
    /// Socket address to bind the HTTP server on.
    pub bind_addr: SocketAddr,
    /// HTTP base URL of the target ClickHouse server.
    pub clickhouse_url: String,
    /// ClickHouse database name containing `trace_events`, `sessions`, and `identities`.
    pub clickhouse_database: String,
    /// ClickHouse user name for HTTP authentication.
    pub clickhouse_user: String,
    /// Optional ClickHouse password (empty string omits `with_password`).
    pub clickhouse_password: String,
    /// Configured static API keys accepted in the `X-API-Key` header.
    pub api_keys: Vec<String>,
    /// Allowed origins for CORS responses.
    pub cors_origins: CorsOrigins,
}

impl ApiConfig {
    /// Loads [`ApiConfig`] from process environment variables, applying documented defaults.
    ///
    /// # Examples
    /// ```no_run
    /// use api_server::ApiConfig;
    ///
    /// let config = ApiConfig::from_env().expect("valid environment config");
    /// println!("Listening on {}", config.bind_addr);
    /// ```
    pub fn from_env() -> Result<Self, ConfigError> {
        Self::from_lookup(|key| std::env::var(key).ok())
    }

    /// Loads [`ApiConfig`] from a custom key lookup closure without mutating process env.
    ///
    /// # Parameters
    /// - `lookup`: Closure resolving an environment variable name to an optional string value.
    ///
    /// # Examples
    /// ```
    /// use api_server::ApiConfig;
    ///
    /// let config = ApiConfig::from_lookup(|_| None).unwrap();
    /// assert_eq!(config.clickhouse_database, "little_eye");
    /// assert_eq!(config.api_keys, vec!["dev-api-key-change-me".to_owned()]);
    /// ```
    pub fn from_lookup<F>(lookup: F) -> Result<Self, ConfigError>
    where
        F: Fn(&str) -> Option<String>,
    {
        let bind_raw =
            non_empty(&lookup, ENV_BIND_ADDR).unwrap_or_else(|| DEFAULT_BIND_ADDR.to_owned());
        let bind_addr =
            bind_raw
                .parse::<SocketAddr>()
                .map_err(|err| ConfigError::InvalidValue {
                    name: ENV_BIND_ADDR,
                    reason: err.to_string(),
                })?;

        let clickhouse_url = non_empty(&lookup, ENV_CLICKHOUSE_URL)
            .unwrap_or_else(|| DEFAULT_CLICKHOUSE_URL.to_owned());
        let clickhouse_database = non_empty(&lookup, ENV_CLICKHOUSE_DATABASE)
            .unwrap_or_else(|| DEFAULT_CLICKHOUSE_DATABASE.to_owned());
        let clickhouse_user = non_empty(&lookup, ENV_CLICKHOUSE_USER)
            .unwrap_or_else(|| DEFAULT_CLICKHOUSE_USER.to_owned());
        let clickhouse_password = lookup(ENV_CLICKHOUSE_PASSWORD)
            .unwrap_or_else(|| DEFAULT_CLICKHOUSE_PASSWORD.to_owned());

        let api_keys = parse_api_keys(lookup(ENV_API_KEYS))?;

        let cors_raw =
            non_empty(&lookup, ENV_CORS_ORIGINS).unwrap_or_else(|| DEFAULT_CORS_ORIGINS.to_owned());
        let cors_origins = CorsOrigins::parse(&cors_raw)?;

        Ok(Self {
            bind_addr,
            clickhouse_url,
            clickhouse_database,
            clickhouse_user,
            clickhouse_password,
            api_keys,
            cors_origins,
        })
    }
}

fn non_empty<F>(lookup: &F, name: &str) -> Option<String>
where
    F: Fn(&str) -> Option<String>,
{
    lookup(name)
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}

fn parse_api_keys(raw: Option<String>) -> Result<Vec<String>, ConfigError> {
    let Some(value) = raw else {
        return Ok(vec![DEFAULT_API_KEY.to_owned()]);
    };

    if value.trim().is_empty() {
        return Err(ConfigError::InvalidValue {
            name: ENV_API_KEYS,
            reason: "must not be empty when set".to_owned(),
        });
    }

    let keys: Vec<String> = value
        .split(',')
        .map(str::trim)
        .filter(|entry| !entry.is_empty())
        .map(str::to_owned)
        .collect();

    if keys.is_empty() {
        return Err(ConfigError::InvalidValue {
            name: ENV_API_KEYS,
            reason: "must contain at least one non-empty key".to_owned(),
        });
    }

    Ok(keys)
}
