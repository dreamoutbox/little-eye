use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{SessionIdentity, TraceEvent};

/// Enriched trace batch chunk produced to Kafka after IP resolution and size splitting.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct KafkaTraceBatch {
    /// Unique identifier for the recorded session (also used as the Kafka partition key).
    pub session_id: Uuid,
    /// Identity context resolved by `ingest-server`.
    pub identity: SessionIdentity,
    /// Page URL associated with this session batch.
    pub url: Option<String>,
    /// Browser user-agent string captured from the batch or request headers.
    pub user_agent: Option<String>,
    /// Subset of events fitting within `DEFAULT_KAFKA_MAX_MESSAGE_BYTES`.
    pub events: Vec<TraceEvent>,
}
