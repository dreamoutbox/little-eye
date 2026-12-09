use std::net::IpAddr;
use std::num::NonZeroU32;
use std::sync::Arc;

use axum::extract::{Request, State};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use governor::clock::DefaultClock;
use governor::state::keyed::DashMapStateStore;
use governor::{Quota, RateLimiter};

use crate::{AppState, IngestError, extract_client_ip, resolve_peer_ip};

type KeyedLimiter = RateLimiter<IpAddr, DashMapStateStore<IpAddr>, DefaultClock>;

/// Per-IP token-bucket rate limiter backed by `governor`.
#[derive(Clone)]
pub struct IpRateLimiter {
    limiter: Arc<KeyedLimiter>,
}

impl IpRateLimiter {
    /// Creates a keyed per-IP rate limiter with the given per-minute refill quota and burst size.
    ///
    /// # Parameters
    /// - `per_minute`: Sustained number of requests allowed per minute for each IP address.
    /// - `burst`: Maximum burst capacity permitted for each IP address.
    ///
    /// # Examples
    /// ```
    /// use std::net::{IpAddr, Ipv4Addr};
    /// use std::num::NonZeroU32;
    /// use ingest_server::IpRateLimiter;
    ///
    /// let limiter = IpRateLimiter::new(
    ///     NonZeroU32::new(60).unwrap(),
    ///     NonZeroU32::new(2).unwrap(),
    /// );
    /// let ip = IpAddr::V4(Ipv4Addr::LOCALHOST);
    /// assert!(limiter.check(ip));
    /// assert!(limiter.check(ip));
    /// assert!(!limiter.check(ip));
    /// ```
    pub fn new(per_minute: NonZeroU32, burst: NonZeroU32) -> Self {
        let quota = Quota::per_minute(per_minute).allow_burst(burst);
        Self {
            limiter: Arc::new(RateLimiter::dashmap(quota)),
        }
    }

    /// Consumes one token for `ip` and returns `true` if the request is allowed.
    ///
    /// # Parameters
    /// - `ip`: Resolved client IPv4 or IPv6 address.
    ///
    /// # Examples
    /// ```
    /// use std::net::{IpAddr, Ipv4Addr};
    /// use std::num::NonZeroU32;
    /// use ingest_server::IpRateLimiter;
    ///
    /// let limiter = IpRateLimiter::new(
    ///     NonZeroU32::new(60).unwrap(),
    ///     NonZeroU32::new(1).unwrap(),
    /// );
    /// assert!(limiter.check(IpAddr::V4(Ipv4Addr::new(192, 0, 2, 1))));
    /// ```
    pub fn check(&self, ip: IpAddr) -> bool {
        self.limiter.check_key(&ip).is_ok()
    }
}

/// Axum middleware enforcing per-IP rate limits using trusted proxy IP extraction.
///
/// # Parameters
/// - `state`: Shared application state providing the rate limiter and trusted proxy list.
/// - `request`: Incoming HTTP request.
/// - `next`: Next service in the Axum middleware chain.
pub async fn rate_limit_middleware(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Response {
    let peer_ip = resolve_peer_ip(request.extensions());
    let client_ip = extract_client_ip(request.headers(), peer_ip, &state.config.trusted_proxies);

    if !state.rate_limiter.check(client_ip) {
        return IngestError::RateLimited.into_response();
    }

    next.run(request).await
}
