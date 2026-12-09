use std::future::Future;
use std::pin::Pin;
use std::time::Duration;

use rdkafka::config::ClientConfig;
use rdkafka::producer::{FutureProducer, FutureRecord};
use trace_core::TRACE_EVENTS_TOPIC;

use crate::IngestError;

const KAFKA_MESSAGE_TIMEOUT_MS: &str = "5000";
const KAFKA_QUEUE_TIMEOUT_SECS: u64 = 5;

/// Boxed future returned by [`KafkaPublisher::publish`] without requiring `async_trait`.
pub type PublishFuture<'a> = Pin<Box<dyn Future<Output = Result<(), IngestError>> + Send + 'a>>;

/// Abstraction over Kafka message production so HTTP handlers can be tested without a live broker.
pub trait KafkaPublisher: Send + Sync {
    /// Publishes one serialized payload to [`TRACE_EVENTS_TOPIC`] under the given partition key.
    ///
    /// # Parameters
    /// - `key`: Kafka record key used for partition affinity (typically `session_id` or `anon_id`).
    /// - `payload`: Serialized JSON bytes representing a `trace_core::KafkaMessage`.
    fn publish(&self, key: String, payload: Vec<u8>) -> PublishFuture<'_>;
}

/// Production [`KafkaPublisher`] backed by `rdkafka`'s asynchronous [`FutureProducer`].
#[derive(Clone)]
pub struct RdkafkaPublisher {
    producer: FutureProducer,
}

impl RdkafkaPublisher {
    /// Creates a new [`RdkafkaPublisher`] connected to the given comma-separated Kafka brokers.
    ///
    /// # Parameters
    /// - `brokers`: Comma-separated `host:port` Kafka bootstrap server list.
    ///
    /// # Examples
    /// ```no_run
    /// use ingest_server::RdkafkaPublisher;
    ///
    /// let publisher = RdkafkaPublisher::new("localhost:9092").expect("create kafka producer");
    /// ```
    pub fn new(brokers: &str) -> Result<Self, IngestError> {
        let producer: FutureProducer = ClientConfig::new()
            .set("bootstrap.servers", brokers)
            .set("message.timeout.ms", KAFKA_MESSAGE_TIMEOUT_MS)
            .create()
            .map_err(|err| IngestError::KafkaPublish(err.to_string()))?;

        Ok(Self { producer })
    }
}

impl KafkaPublisher for RdkafkaPublisher {
    fn publish(&self, key: String, payload: Vec<u8>) -> PublishFuture<'_> {
        Box::pin(async move {
            let record = FutureRecord::to(TRACE_EVENTS_TOPIC)
                .key(&key)
                .payload(&payload);
            self.producer
                .send(record, Duration::from_secs(KAFKA_QUEUE_TIMEOUT_SECS))
                .await
                .map_err(|(err, _)| IngestError::KafkaPublish(err.to_string()))?;
            Ok(())
        })
    }
}
