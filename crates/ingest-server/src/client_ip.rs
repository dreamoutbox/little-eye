use std::collections::HashSet;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};

use axum::extract::ConnectInfo;
use axum::http::{Extensions, HeaderMap};
use trace_core::{HEADER_FORWARDED_FOR, HEADER_REAL_IP};

use crate::ConfigError;

/// Allowlist of reverse-proxy IP addresses whose forwarding headers are trusted.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct TrustedProxyList {
    proxies: HashSet<IpAddr>,
}

impl TrustedProxyList {
    /// Creates an empty [`TrustedProxyList`] that trusts no forwarding headers.
    ///
    /// # Examples
    /// ```
    /// use std::net::{IpAddr, Ipv4Addr};
    /// use ingest_server::TrustedProxyList;
    ///
    /// let list = TrustedProxyList::empty();
    /// assert!(!list.is_trusted(IpAddr::V4(Ipv4Addr::LOCALHOST)));
    /// ```
    pub fn empty() -> Self {
        Self::default()
    }

    /// Builds a [`TrustedProxyList`] from an iterator of trusted proxy IP addresses.
    ///
    /// # Parameters
    /// - `ips`: Iterator yielding IPv4 or IPv6 addresses of trusted reverse proxies.
    ///
    /// # Examples
    /// ```
    /// use std::net::{IpAddr, Ipv4Addr};
    /// use ingest_server::TrustedProxyList;
    ///
    /// let list = TrustedProxyList::from_ips([IpAddr::V4(Ipv4Addr::LOCALHOST)]);
    /// assert!(list.is_trusted(IpAddr::V4(Ipv4Addr::LOCALHOST)));
    /// ```
    pub fn from_ips<I>(ips: I) -> Self
    where
        I: IntoIterator<Item = IpAddr>,
    {
        Self {
            proxies: ips.into_iter().collect(),
        }
    }

    /// Parses a comma-separated list of IPv4 or IPv6 addresses from `TRUSTED_PROXIES`.
    ///
    /// # Parameters
    /// - `raw`: Comma-separated IP address string (empty values produce an empty list).
    ///
    /// # Examples
    /// ```
    /// use std::net::{IpAddr, Ipv4Addr};
    /// use ingest_server::TrustedProxyList;
    ///
    /// let list = TrustedProxyList::from_csv("127.0.0.1, ::1").unwrap();
    /// assert!(list.is_trusted(IpAddr::V4(Ipv4Addr::LOCALHOST)));
    /// ```
    pub fn from_csv(raw: &str) -> Result<Self, ConfigError> {
        let mut proxies = HashSet::new();
        for segment in raw.split(',') {
            let trimmed = segment.trim();
            if trimmed.is_empty() {
                continue;
            }
            let ip: IpAddr = trimmed.parse().map_err(|err| ConfigError::InvalidValue {
                name: "TRUSTED_PROXIES",
                reason: format!("invalid IP '{trimmed}': {err}"),
            })?;
            proxies.insert(ip);
        }
        Ok(Self { proxies })
    }

    /// Returns `true` when `ip` belongs to the configured trusted proxy allowlist.
    ///
    /// # Parameters
    /// - `ip`: Immediate TCP peer IP address to check.
    ///
    /// # Examples
    /// ```
    /// use std::net::{IpAddr, Ipv4Addr};
    /// use ingest_server::TrustedProxyList;
    ///
    /// let list = TrustedProxyList::from_csv("10.0.0.1").unwrap();
    /// assert!(list.is_trusted("10.0.0.1".parse().unwrap()));
    /// assert!(!list.is_trusted(IpAddr::V4(Ipv4Addr::LOCALHOST)));
    /// ```
    pub fn is_trusted(&self, ip: IpAddr) -> bool {
        self.proxies.contains(&ip)
    }
}

/// Extracts the peer IP address from Axum request extensions, falling back to `0.0.0.0`
/// in unit tests where `ConnectInfo<SocketAddr>` is not attached.
///
/// # Parameters
/// - `extensions`: Request extension map from an Axum `Request` or `Parts`.
///
/// # Examples
/// ```
/// use std::net::{IpAddr, Ipv4Addr};
/// use axum::http::Extensions;
/// use ingest_server::resolve_peer_ip;
///
/// let extensions = Extensions::new();
/// assert_eq!(resolve_peer_ip(&extensions), IpAddr::V4(Ipv4Addr::UNSPECIFIED));
/// ```
pub fn resolve_peer_ip(extensions: &Extensions) -> IpAddr {
    extensions
        .get::<ConnectInfo<SocketAddr>>()
        .map(|info| info.0.ip())
        .unwrap_or(IpAddr::V4(Ipv4Addr::UNSPECIFIED))
}

/// Resolves the real client IP address from forwarding headers when behind a trusted proxy,
/// or returns `peer_addr` directly to prevent header spoofing.
///
/// Checks `X-Forwarded-For` (leftmost valid IP) first, then falls back to `X-Real-IP`.
/// Both IPv4 and IPv6 addresses are handled uniformly via [`std::net::IpAddr`].
///
/// # Parameters
/// - `headers`: Incoming HTTP request headers.
/// - `peer_addr`: Immediate TCP peer IP address from `ConnectInfo`.
/// - `trusted_proxies`: Allowlist of proxies whose forwarding headers are honored.
///
/// # Examples
/// ```
/// use std::net::{IpAddr, Ipv4Addr};
/// use axum::http::{HeaderMap, HeaderValue};
/// use ingest_server::{TrustedProxyList, extract_client_ip};
///
/// let mut headers = HeaderMap::new();
/// headers.insert("x-forwarded-for", HeaderValue::from_static("203.0.113.10, 10.0.0.1"));
/// let trusted = TrustedProxyList::from_csv("127.0.0.1").unwrap();
/// let resolved = extract_client_ip(&headers, IpAddr::V4(Ipv4Addr::LOCALHOST), &trusted);
/// assert_eq!(resolved, "203.0.113.10".parse::<IpAddr>().unwrap());
/// ```
pub fn extract_client_ip(
    headers: &HeaderMap,
    peer_addr: IpAddr,
    trusted_proxies: &TrustedProxyList,
) -> IpAddr {
    // Only honor forwarding headers from known reverse proxies so direct clients cannot spoof rate-limit keys.
    if !trusted_proxies.is_trusted(peer_addr) {
        return peer_addr;
    }

    if let Some(forwarded) = extract_forwarded_for(headers) {
        return forwarded;
    }

    if let Some(real_ip) = extract_real_ip(headers) {
        return real_ip;
    }

    peer_addr
}

fn extract_forwarded_for(headers: &HeaderMap) -> Option<IpAddr> {
    let raw = headers.get(HEADER_FORWARDED_FOR)?.to_str().ok()?;
    raw.split(',').find_map(parse_ip_token)
}

fn extract_real_ip(headers: &HeaderMap) -> Option<IpAddr> {
    let raw = headers.get(HEADER_REAL_IP)?.to_str().ok()?;
    parse_ip_token(raw)
}

fn parse_ip_token(token: &str) -> Option<IpAddr> {
    let trimmed = token.trim();
    if trimmed.is_empty() {
        return None;
    }

    if let Ok(ip) = trimmed.parse::<IpAddr>() {
        return Some(ip);
    }

    // Handle bracketed IPv6 tokens (e.g. "[2001:db8::1]") or host:port forwarded values.
    if let Some(unbracketed) = trimmed.strip_prefix('[').and_then(|s| s.strip_suffix(']'))
        && let Ok(ip) = unbracketed.parse::<IpAddr>()
    {
        return Some(ip);
    }

    trimmed.parse::<SocketAddr>().ok().map(|addr| addr.ip())
}
