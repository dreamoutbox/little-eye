use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use rdkafka::Message;
use rdkafka::config::ClientConfig;
use rdkafka::consumer::{CommitMode, Consumer, StreamConsumer};
use rdkafka::error::{KafkaError, RDKafkaErrorCode};
use tokio::time::{Instant, MissedTickBehavior};
use trace_core::{KafkaMessage, TRACE_EVENTS_TOPIC};
use tracing::{error, info, warn};

use crate::{BatchBuffer, ClickHouseSink, ConsumerConfig, ConsumerError};

const KAFKA_AUTO_COMMIT: &str = "false";
const KAFKA_OFFSET_RESET: &str = "earliest";
const KAFKA_PARTITION_EOF: &str = "false";
const SHUTDOWN_MAX_FLUSH_ATTEMPTS: usize = 3;

/// Creates and subscribes a Kafka [`StreamConsumer`] with manual offset commits enabled.
///
/// # Parameters
/// - `config`: Consumer configuration supplying `kafka_brokers` and `kafka_group_id`.
///
/// # Examples
/// ```no_run
/// use trace_consumer::{ConsumerConfig, build_kafka_consumer};
///
/// let config = ConsumerConfig::from_env().unwrap();
/// let consumer = build_kafka_consumer(&config).unwrap();
/// drop(consumer);
/// ```
pub fn build_kafka_consumer(config: &ConsumerConfig) -> Result<StreamConsumer, ConsumerError> {
    let consumer: StreamConsumer = ClientConfig::new()
        .set("bootstrap.servers", &config.kafka_brokers)
        .set("group.id", &config.kafka_group_id)
        .set("enable.auto.commit", KAFKA_AUTO_COMMIT)
        .set("auto.offset.reset", KAFKA_OFFSET_RESET)
        .set("enable.partition.eof", KAFKA_PARTITION_EOF)
        .create()?;

    consumer.subscribe(&[TRACE_EVENTS_TOPIC])?;
    Ok(consumer)
}

/// Runs the Kafka-to-ClickHouse batching consumer loop until `shutdown` resolves.
///
/// Flushes buffered batches when `BATCH_MAX_SIZE` messages accumulate, `FLUSH_INTERVAL_MS`
/// elapses, or `shutdown` triggers. Offsets are committed synchronously only after a
/// successful ClickHouse flush.
///
/// # Parameters
/// - `config`: Consumer batching, retry, and topic configuration.
/// - `consumer`: Subscribed `rdkafka::consumer::StreamConsumer` with auto-commit disabled.
/// - `sink`: ClickHouse bulk writer implementation.
/// - `shutdown`: Future resolving when graceful termination is requested (e.g. SIGTERM/SIGINT).
///
/// # Examples
/// ```no_run
/// use std::sync::Arc;
/// use trace_consumer::{
///     ClickHouseClientSink, ConsumerConfig, build_clickhouse_client, build_kafka_consumer,
///     run_consumer,
/// };
///
/// # async fn example() -> Result<(), trace_consumer::ConsumerError> {
/// let config = ConsumerConfig::from_env()?;
/// let consumer = build_kafka_consumer(&config)?;
/// let sink = Arc::new(ClickHouseClientSink::new(build_clickhouse_client(&config)));
/// run_consumer(config, consumer, sink, std::future::pending()).await
/// # }
/// ```
pub async fn run_consumer<F>(
    config: ConsumerConfig,
    consumer: StreamConsumer,
    sink: Arc<dyn ClickHouseSink>,
    shutdown: F,
) -> Result<(), ConsumerError>
where
    F: Future<Output = ()>,
{
    let flush_period = Duration::from_millis(config.flush_interval_ms);
    let retry_backoff = Duration::from_millis(config.retry_backoff_ms);
    let mut flush_interval = tokio::time::interval_at(Instant::now() + flush_period, flush_period);
    flush_interval.set_missed_tick_behavior(MissedTickBehavior::Delay);

    let mut buffer = BatchBuffer::new();
    tokio::pin!(shutdown);

    info!(
        topic = TRACE_EVENTS_TOPIC,
        group_id = %config.kafka_group_id,
        batch_max_size = config.batch_max_size,
        flush_interval_ms = config.flush_interval_ms,
        "trace-consumer loop started"
    );

    loop {
        tokio::select! {
            _ = &mut shutdown => {
                info!("shutdown signal received, flushing remaining buffer");
                break;
            }
            _ = flush_interval.tick() => {
                if buffer.is_empty() {
                    continue;
                }
                let completed = flush_until_success_or_shutdown(
                    sink.as_ref(),
                    &mut buffer,
                    retry_backoff,
                    shutdown.as_mut(),
                    || commit_consumer_offsets(&consumer),
                ).await;
                if !completed {
                    break;
                }
            }
            recv_result = consumer.recv() => {
                handle_kafka_recv(recv_result, &mut buffer);
                if !buffer.should_flush(config.batch_max_size) {
                    continue;
                }
                let completed = flush_until_success_or_shutdown(
                    sink.as_ref(),
                    &mut buffer,
                    retry_backoff,
                    shutdown.as_mut(),
                    || commit_consumer_offsets(&consumer),
                ).await;
                flush_interval.reset();
                if !completed {
                    break;
                }
            }
        }
    }

    flush_on_shutdown(sink.as_ref(), &mut buffer, retry_backoff, || {
        commit_consumer_offsets(&consumer)
    })
    .await;

    info!("trace-consumer exited cleanly");
    Ok(())
}

/// Flushes `buffer` via `sink`, retrying after `retry_backoff` on failure without dropping
/// rows or invoking `commit_fn`. Returns `true` once flushed and cleared, or `false` if
/// `shutdown` fires during a retry backoff wait.
///
/// # Parameters
/// - `sink`: ClickHouse bulk writer target.
/// - `buffer`: Accumulated batch rows (cleared only after `sink.flush` succeeds).
/// - `retry_backoff`: Wait duration between failed insert attempts.
/// - `shutdown`: Pinned shutdown future checked during retry backoff sleeps.
/// - `commit_fn`: Callback executed strictly after a successful ClickHouse flush.
///
/// # Examples
/// ```
/// use std::time::Duration;
/// use trace_consumer::{BatchBuffer, ClickHouseSink, ConsumerError};
/// use trace_consumer::consumer_loop::flush_until_success_or_shutdown;
///
/// # async fn doc_check(sink: &dyn ClickHouseSink) {
/// let mut buffer = BatchBuffer::new();
/// let shutdown = std::future::pending::<()>();
/// tokio::pin!(shutdown);
/// let flushed = flush_until_success_or_shutdown(
///     sink,
///     &mut buffer,
///     Duration::from_millis(10),
///     shutdown,
///     || Ok(()),
/// ).await;
/// assert!(flushed);
/// # }
/// ```
pub async fn flush_until_success_or_shutdown<S, C, F>(
    sink: &S,
    buffer: &mut BatchBuffer,
    retry_backoff: Duration,
    mut shutdown: Pin<&mut F>,
    mut commit_fn: C,
) -> bool
where
    S: ClickHouseSink + ?Sized,
    C: FnMut() -> Result<(), ConsumerError>,
    F: Future<Output = ()>,
{
    if buffer.is_empty() {
        return true;
    }

    loop {
        if try_flush_and_commit(sink, buffer, &mut commit_fn).await {
            return true;
        }

        tokio::select! {
            _ = &mut shutdown => {
                warn!("shutdown requested while waiting to retry ClickHouse flush");
                return false;
            }
            _ = tokio::time::sleep(retry_backoff) => {}
        }
    }
}

async fn flush_on_shutdown<S, C>(
    sink: &S,
    buffer: &mut BatchBuffer,
    retry_backoff: Duration,
    mut commit_fn: C,
) where
    S: ClickHouseSink + ?Sized,
    C: FnMut() -> Result<(), ConsumerError>,
{
    if buffer.is_empty() {
        return;
    }

    for attempt in 1..=SHUTDOWN_MAX_FLUSH_ATTEMPTS {
        if try_flush_and_commit(sink, buffer, &mut commit_fn).await {
            return;
        }
        if attempt < SHUTDOWN_MAX_FLUSH_ATTEMPTS {
            tokio::time::sleep(retry_backoff).await;
        }
    }

    error!(
        pending_messages = buffer.pending_messages(),
        attempts = SHUTDOWN_MAX_FLUSH_ATTEMPTS,
        "shutdown flush exhausted retries; leaving Kafka offsets uncommitted"
    );
}

async fn try_flush_and_commit<S, C>(
    sink: &S,
    buffer: &mut BatchBuffer,
    commit_fn: &mut C,
) -> bool
where
    S: ClickHouseSink + ?Sized,
    C: FnMut() -> Result<(), ConsumerError>,
{
    let event_count = buffer.trace_events().len();
    let session_count = buffer.sessions().len();
    let identity_count = buffer.identities().len();

    if let Err(err) = sink.flush(buffer).await {
        error!(
            error = %err,
            event_count,
            session_count,
            identity_count,
            "ClickHouse bulk insert failed; retaining buffer and skipping offset commit"
        );
        return false;
    }

    if let Err(err) = commit_fn() {
        error!(
            error = %err,
            "Kafka synchronous offset commit failed after ClickHouse flush"
        );
    }

    info!(
        event_count,
        session_count,
        identity_count,
        "flushed batch to ClickHouse and committed Kafka offsets"
    );
    buffer.clear();
    true
}

fn handle_kafka_recv(
    recv_result: Result<rdkafka::message::BorrowedMessage<'_>, KafkaError>,
    buffer: &mut BatchBuffer,
) {
    let message = match recv_result {
        Ok(msg) => msg,
        Err(err) => {
            warn!(error = %err, "kafka receive error");
            return;
        }
    };

    let Some(payload) = message.payload() else {
        warn!(
            partition = message.partition(),
            offset = message.offset(),
            "skipping kafka message with empty payload"
        );
        return;
    };

    let decoded = match serde_json::from_slice::<KafkaMessage>(payload) {
        Ok(msg) => msg,
        Err(err) => {
            error!(
                error = %err,
                partition = message.partition(),
                offset = message.offset(),
                "failed to deserialize KafkaMessage; skipping malformed payload"
            );
            return;
        }
    };

    if let Err(err) = buffer.push_kafka_message(decoded) {
        error!(
            error = %err,
            partition = message.partition(),
            offset = message.offset(),
            "failed to buffer KafkaMessage"
        );
    }
}

fn commit_consumer_offsets(consumer: &StreamConsumer) -> Result<(), ConsumerError> {
    match consumer.commit_consumer_state(CommitMode::Sync) {
        Ok(()) => Ok(()),
        // NoOffset happens if only malformed/empty messages were skipped before a flush.
        Err(KafkaError::ConsumerCommit(RDKafkaErrorCode::NoOffset)) => Ok(()),
        Err(err) => Err(ConsumerError::Kafka(err)),
    }
}
