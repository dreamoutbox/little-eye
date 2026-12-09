use thiserror::Error;

/// Configuration loading errors for `api-server`.
#[derive(Debug, Error)]
pub enum ConfigError {
    /// An environment variable value could not be parsed or failed validation.
    #[error("invalid configuration for {name}: {reason}")]
    InvalidValue {
        /// Environment variable name that failed validation.
        name: &'static str,
        /// Human-readable reason explaining the validation failure.
        reason: String,
    },
}
