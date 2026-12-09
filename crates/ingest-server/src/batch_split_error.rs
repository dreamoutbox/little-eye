use thiserror::Error;

/// Errors produced when chunking a [`trace_core::KafkaTraceBatch`] for Kafka message limits.
#[derive(Debug, Error)]
pub enum BatchSplitError {
    /// A single event wrapped in the batch envelope already exceeds the configured limit.
    #[error("event at index {index} requires {size_bytes} bytes, exceeding limit of {max_bytes} bytes")]
    SingleEventTooLarge {
        /// Zero-based index of the oversized event within the incoming batch.
        index: usize,
        /// Serialized byte size of a single-event `KafkaMessage::TraceBatch` payload.
        size_bytes: usize,
        /// Configured maximum Kafka message byte budget.
        max_bytes: usize,
    },
    /// JSON serialization failed while measuring or encoding a batch chunk.
    #[error("failed to serialize trace batch chunk: {0}")]
    Serialization(#[from] serde_json::Error),
}
