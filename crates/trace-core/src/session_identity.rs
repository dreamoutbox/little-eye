use std::net::IpAddr;

use serde::{Deserialize, Serialize};

/// Resolved identity context attached by `ingest-server` to forwarded trace batches.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SessionIdentity {
    /// Client-generated anonymous identifier persisted across sessions in `localStorage`.
    pub anon_id: String,
    /// Authenticated application user identifier, present once `identify()` is called.
    pub user_id: Option<String>,
    /// Client IPv4 or IPv6 address resolved at ingestion for rate limiting and analytics.
    pub ip_address: IpAddr,
}
