use serde::{Deserialize, Serialize};

use crate::{IdentifyEvent, KafkaTraceBatch};

/// Envelope published onto the `trace-events` Kafka topic.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "message_type", rename_all = "snake_case")]
pub enum KafkaMessage {
    /// Chunk of recorded session trace events ready for bulk ClickHouse ingestion.
    TraceBatch(KafkaTraceBatch),
    /// Identity alias linking an `anon_id` to a `user_id` in the `identities` table.
    Identify(IdentifyEvent),
}
