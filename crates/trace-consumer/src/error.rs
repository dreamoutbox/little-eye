use thiserror::Error;

use crate::ConfigError;

/// Errors produced during consumer configuration, Kafka polling/commits,
/// message deserialization, or ClickHouse bulk writes.
#[derive(Debug, Error)]
pub enum ConsumerError {
    /// Environment configuration loading or validation failure.
    #[error("configuration error: {0}")]
    Config(#[from] ConfigError),
    /// Kafka consumer initialization, polling, or offset commit failure.
    #[error("kafka error: {0}")]
    Kafka(#[from] rdkafka::error::KafkaError),
    /// ClickHouse client or bulk insert failure.
    #[error("clickhouse error: {0}")]
    ClickHouse(#[from] clickhouse::error::Error),
    /// JSON serialization or deserialization failure.
    #[error("serialization error: {0}")]
    Serialization(#[from] serde_json::Error),
}
