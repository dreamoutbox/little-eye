use thiserror::Error;

/// Errors returned when loading or validating [`crate::ConsumerConfig`] from environment variables.
#[derive(Debug, Error)]
pub enum ConfigError {
    /// An environment variable failed to parse into its expected type or violated constraints.
    #[error("invalid value for {name}: {reason}")]
    InvalidValue {
        /// Environment variable name that failed validation.
        name: &'static str,
        /// Human-readable reason describing why the value was rejected.
        reason: String,
    },
}
