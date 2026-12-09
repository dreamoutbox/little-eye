use std::future::Future;
use std::pin::Pin;

use clickhouse::{Client, Row};
use serde::Serialize;

use crate::{BatchBuffer, ConsumerConfig, ConsumerError};

const TABLE_TRACE_EVENTS: &str = "trace_events";
const TABLE_SESSIONS: &str = "sessions";
const TABLE_IDENTITIES: &str = "identities";

/// Boxed future returned by [`ClickHouseSink::flush`] without requiring `async_trait`.
pub type FlushFuture<'a> = Pin<Box<dyn Future<Output = Result<(), ConsumerError>> + Send + 'a>>;

/// Abstraction over ClickHouse batch writes so consumer retry and commit logic can be tested.
pub trait ClickHouseSink: Send + Sync {
    /// Persists all non-empty tables in `batch` to ClickHouse.
    ///
    /// # Parameters
    /// - `batch`: Buffered trace events, aggregated session rows, and identity alias rows.
    fn flush<'a>(&'a self, batch: &'a BatchBuffer) -> FlushFuture<'a>;
}

/// Production [`ClickHouseSink`] backed by `clickhouse::Client` native RowBinary bulk inserts.
#[derive(Clone)]
pub struct ClickHouseClientSink {
    client: Client,
}

impl ClickHouseClientSink {
    /// Creates a new [`ClickHouseClientSink`] wrapping an initialized `clickhouse::Client`.
    ///
    /// # Parameters
    /// - `client`: Configured `clickhouse::Client` pointing at the target database.
    ///
    /// # Examples
    /// ```
    /// use trace_consumer::{ClickHouseClientSink, ConsumerConfig, build_clickhouse_client};
    ///
    /// let config = ConsumerConfig::from_lookup(|_| None).unwrap();
    /// let sink = ClickHouseClientSink::new(build_clickhouse_client(&config));
    /// drop(sink);
    /// ```
    pub fn new(client: Client) -> Self {
        Self { client }
    }
}

impl ClickHouseSink for ClickHouseClientSink {
    fn flush<'a>(&'a self, batch: &'a BatchBuffer) -> FlushFuture<'a> {
        Box::pin(async move {
            insert_rows(&self.client, TABLE_TRACE_EVENTS, batch.trace_events().iter()).await?;
            insert_rows(&self.client, TABLE_SESSIONS, batch.sessions().values()).await?;
            insert_rows(&self.client, TABLE_IDENTITIES, batch.identities().iter()).await?;
            Ok(())
        })
    }
}

/// Builds a `clickhouse::Client` configured from [`ConsumerConfig`].
///
/// # Parameters
/// - `config`: Loaded consumer configuration specifying URL, database, user, and optional password.
///
/// # Examples
/// ```
/// use trace_consumer::{ConsumerConfig, build_clickhouse_client};
///
/// let config = ConsumerConfig::from_lookup(|_| None).unwrap();
/// let _client = build_clickhouse_client(&config);
/// ```
pub fn build_clickhouse_client(config: &ConsumerConfig) -> Client {
    let mut client = Client::default()
        .with_url(&config.clickhouse_url)
        .with_database(&config.clickhouse_database)
        .with_user(&config.clickhouse_user);

    if !config.clickhouse_password.is_empty() {
        client = client.with_password(&config.clickhouse_password);
    }

    client
}

async fn insert_rows<'a, T, I>(
    client: &Client,
    table: &str,
    rows: I,
) -> Result<(), ConsumerError>
where
    T: Row + Serialize + 'a,
    I: IntoIterator<Item = &'a T>,
{
    let mut iter = rows.into_iter().peekable();
    if iter.peek().is_none() {
        return Ok(());
    }

    let mut insert = client.insert::<T>(table)?;
    for row in iter {
        insert.write(row).await?;
    }
    insert.end().await?;
    Ok(())
}
