use axum::http::HeaderValue;

use crate::ConfigError;

const WILDCARD_ORIGIN: &str = "*";

/// Parsed CORS origin policy for the HTTP query API server.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CorsOrigins {
    /// Allow requests from any origin (`*`).
    Any,
    /// Allow requests only from an explicit allowlist of origin header values.
    AllowList(Vec<HeaderValue>),
}

impl CorsOrigins {
    /// Parses a `CORS_ORIGINS` configuration string into a [`CorsOrigins`] policy.
    ///
    /// Accepts `"*"` for wildcard access, or a comma-separated list of explicit
    /// origin URLs. Returns [`ConfigError::InvalidValue`] if the string yields no valid origins.
    ///
    /// # Parameters
    /// - `raw`: Raw `CORS_ORIGINS` environment variable value.
    ///
    /// # Examples
    /// ```
    /// use api_server::CorsOrigins;
    ///
    /// assert_eq!(CorsOrigins::parse("*").unwrap(), CorsOrigins::Any);
    /// assert!(matches!(
    ///     CorsOrigins::parse("http://localhost:5173,http://localhost:3000").unwrap(),
    ///     CorsOrigins::AllowList(_)
    /// ));
    /// ```
    pub fn parse(raw: &str) -> Result<Self, ConfigError> {
        let trimmed = raw.trim();
        if trimmed == WILDCARD_ORIGIN {
            return Ok(Self::Any);
        }

        let mut origins = Vec::new();
        for entry in trimmed.split(',') {
            let candidate = entry.trim();
            if candidate.is_empty() {
                continue;
            }
            if candidate == WILDCARD_ORIGIN {
                return Ok(Self::Any);
            }
            let header_value =
                HeaderValue::from_str(candidate).map_err(|err| ConfigError::InvalidValue {
                    name: "CORS_ORIGINS",
                    reason: format!("invalid origin header '{candidate}': {err}"),
                })?;
            origins.push(header_value);
        }

        if origins.is_empty() {
            return Err(ConfigError::InvalidValue {
                name: "CORS_ORIGINS",
                reason: "must contain at least one origin or '*'".to_owned(),
            });
        }

        Ok(Self::AllowList(origins))
    }
}
