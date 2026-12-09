use crate::ConfigError;

const ENV_KAFKA_BROKERS: &str = "KAFKA_BROKERS";
const ENV_KAFKA_GROUP_ID: &str = "KAFKA_GROUP_ID";
const ENV_CLICKHOUSE_URL: &str = "CLICKHOUSE_URL";
const ENV_CLICKHOUSE_DATABASE: &str = "CLICKHOUSE_DATABASE";
const ENV_CLICKHOUSE_USER: &str = "CLICKHOUSE_USER";
const ENV_CLICKHOUSE_PASSWORD: &str = "CLICKHOUSE_PASSWORD";
const ENV_BATCH_MAX_SIZE: &str = "BATCH_MAX_SIZE";
const ENV_FLUSH_INTERVAL_MS: &str = "FLUSH_INTERVAL_MS";
const ENV_RETRY_BACKOFF_MS: &str = "RETRY_BACKOFF_MS";

const DEFAULT_KAFKA_BROKERS: &str = "localhost:9092";
const DEFAULT_KAFKA_GROUP_ID: &str = "little-eye-trace-consumer";
const DEFAULT_CLICKHOUSE_URL: &str = "http://localhost:8123";
const DEFAULT_CLICKHOUSE_DATABASE: &str = "little_eye";
const DEFAULT_CLICKHOUSE_USER: &str = "default";
const DEFAULT_CLICKHOUSE_PASSWORD: &str = "";
const DEFAULT_BATCH_MAX_SIZE: usize = 100;
const DEFAULT_FLUSH_INTERVAL_MS: u64 = 2000;
const DEFAULT_RETRY_BACKOFF_MS: u64 = 1000;

/// Runtime configuration for `trace-consumer`, loaded from environment variables.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConsumerConfig {
    /// Comma-separated Kafka bootstrap broker list.
    pub kafka_brokers: String,
    /// Kafka consumer group identifier used for offset tracking.
    pub kafka_group_id: String,
    /// HTTP base URL of the target ClickHouse server.
    pub clickhouse_url: String,
    /// ClickHouse database name containing `trace_events`, `sessions`, and `identities`.
    pub clickhouse_database: String,
    /// ClickHouse user name for HTTP authentication.
    pub clickhouse_user: String,
    /// Optional ClickHouse password (empty string omits `with_password`).
    pub clickhouse_password: String,
    /// Maximum buffered Kafka messages before triggering an immediate flush.
    pub batch_max_size: usize,
    /// Maximum time in milliseconds between periodic ClickHouse flushes.
    pub flush_interval_ms: u64,
    /// Delay in milliseconds before retrying a failed ClickHouse insert.
    pub retry_backoff_ms: u64,
}

impl ConsumerConfig {
    /// Loads [`ConsumerConfig`] from process environment variables, applying documented defaults.
    ///
    /// # Examples
    /// ```no_run
    /// use trace_consumer::ConsumerConfig;
    ///
    /// let config = ConsumerConfig::from_env().expect("valid consumer config");
    /// println!("Consuming from {}", config.kafka_brokers);
    /// ```
    pub fn from_env() -> Result<Self, ConfigError> {
        Self::from_lookup(|key| std::env::var(key).ok())
    }

    /// Loads [`ConsumerConfig`] from a custom key lookup closure without mutating process env.
    ///
    /// # Parameters
    /// - `lookup`: Closure resolving an environment variable name to an optional string value.
    ///
    /// # Examples
    /// ```
    /// use trace_consumer::ConsumerConfig;
    ///
    /// let config = ConsumerConfig::from_lookup(|_| None).unwrap();
    /// assert_eq!(config.kafka_group_id, "little-eye-trace-consumer");
    /// assert_eq!(config.batch_max_size, 100);
    /// ```
    pub fn from_lookup<F>(lookup: F) -> Result<Self, ConfigError>
    where
        F: Fn(&str) -> Option<String>,
    {
        let kafka_brokers =
            non_empty(&lookup, ENV_KAFKA_BROKERS).unwrap_or_else(|| DEFAULT_KAFKA_BROKERS.to_owned());
        let kafka_group_id =
            non_empty(&lookup, ENV_KAFKA_GROUP_ID).unwrap_or_else(|| DEFAULT_KAFKA_GROUP_ID.to_owned());
        let clickhouse_url =
            non_empty(&lookup, ENV_CLICKHOUSE_URL).unwrap_or_else(|| DEFAULT_CLICKHOUSE_URL.to_owned());
        let clickhouse_database = non_empty(&lookup, ENV_CLICKHOUSE_DATABASE)
            .unwrap_or_else(|| DEFAULT_CLICKHOUSE_DATABASE.to_owned());
        let clickhouse_user =
            non_empty(&lookup, ENV_CLICKHOUSE_USER).unwrap_or_else(|| DEFAULT_CLICKHOUSE_USER.to_owned());
        let clickhouse_password =
            lookup(ENV_CLICKHOUSE_PASSWORD).unwrap_or_else(|| DEFAULT_CLICKHOUSE_PASSWORD.to_owned());

        let batch_max_size = parse_positive_usize(
            non_empty(&lookup, ENV_BATCH_MAX_SIZE),
            ENV_BATCH_MAX_SIZE,
            DEFAULT_BATCH_MAX_SIZE,
        )?;
        let flush_interval_ms = parse_positive_u64(
            non_empty(&lookup, ENV_FLUSH_INTERVAL_MS),
            ENV_FLUSH_INTERVAL_MS,
            DEFAULT_FLUSH_INTERVAL_MS,
        )?;
        let retry_backoff_ms = parse_positive_u64(
            non_empty(&lookup, ENV_RETRY_BACKOFF_MS),
            ENV_RETRY_BACKOFF_MS,
            DEFAULT_RETRY_BACKOFF_MS,
        )?;

        Ok(Self {
            kafka_brokers,
            kafka_group_id,
            clickhouse_url,
            clickhouse_database,
            clickhouse_user,
            clickhouse_password,
            batch_max_size,
            flush_interval_ms,
            retry_backoff_ms,
        })
    }
}

fn non_empty<F>(lookup: &F, name: &str) -> Option<String>
where
    F: Fn(&str) -> Option<String>,
{
    lookup(name).filter(|value| !value.trim().is_empty())
}

fn parse_positive_usize(
    raw: Option<String>,
    name: &'static str,
    default_value: usize,
) -> Result<usize, ConfigError> {
    let parsed = match raw {
        Some(value) => value.trim().parse::<usize>().map_err(|err| ConfigError::InvalidValue {
            name,
            reason: err.to_string(),
        })?,
        None => default_value,
    };

    if parsed == 0 {
        return Err(ConfigError::InvalidValue {
            name,
            reason: "must be greater than zero".to_owned(),
        });
    }

    Ok(parsed)
}

fn parse_positive_u64(
    raw: Option<String>,
    name: &'static str,
    default_value: u64,
) -> Result<u64, ConfigError> {
    let parsed = match raw {
        Some(value) => value.trim().parse::<u64>().map_err(|err| ConfigError::InvalidValue {
            name,
            reason: err.to_string(),
        })?,
        None => default_value,
    };

    if parsed == 0 {
        return Err(ConfigError::InvalidValue {
            name,
            reason: "must be greater than zero".to_owned(),
        });
    }

    Ok(parsed)
}
