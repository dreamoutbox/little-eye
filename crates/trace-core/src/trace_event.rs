use serde::{Deserialize, Serialize};

use crate::TraceEventPayload;

const KIND_SNAPSHOT: &str = "snapshot";
const KIND_MUTATION: &str = "mutation";
const KIND_INPUT: &str = "input";
const KIND_CONSOLE: &str = "console";
const KIND_NETWORK: &str = "network";
const KIND_LIFECYCLE: &str = "lifecycle";

const CONSOLE_LEVEL_POINTER: &str = "/data/payload/level";
const CONSOLE_ERROR_LEVEL: &str = "error";
const NETWORK_OK_POINTER: &str = "/data/payload/ok";
const NETWORK_STATUS_POINTER: &str = "/data/payload/status";
const HTTP_ERROR_STATUS_MIN: u64 = 400;

/// Tagged union of all trace event categories emitted by the frontend recorder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum TraceEvent {
    /// Full DOM tree snapshot captured at session start or route transition.
    Snapshot(TraceEventPayload),
    /// Incremental DOM mutation recorded during interaction.
    Mutation(TraceEventPayload),
    /// User input event (clicks, mouse movement, text input, scrolling).
    Input(TraceEventPayload),
    /// Intercepted browser console log, warn, or error entry.
    Console(TraceEventPayload),
    /// Intercepted `fetch` or `XMLHttpRequest` network call summary.
    Network(TraceEventPayload),
    /// Session or page lifecycle marker (load, unload, visibility change).
    Lifecycle(TraceEventPayload),
}

impl TraceEvent {
    /// Returns the canonical snake_case variant name for storage and filtering.
    ///
    /// # Examples
    /// ```
    /// use serde_json::json;
    /// use trace_core::{TraceEvent, TraceEventPayload};
    /// use uuid::Uuid;
    ///
    /// let event = TraceEvent::Snapshot(TraceEventPayload {
    ///     event_id: Uuid::nil(),
    ///     timestamp: 1_700_000_000_000,
    ///     seq: 1,
    ///     raw: json!({}),
    /// });
    /// assert_eq!(event.kind_name(), "snapshot");
    /// ```
    pub fn kind_name(&self) -> &'static str {
        match self {
            Self::Snapshot(_) => KIND_SNAPSHOT,
            Self::Mutation(_) => KIND_MUTATION,
            Self::Input(_) => KIND_INPUT,
            Self::Console(_) => KIND_CONSOLE,
            Self::Network(_) => KIND_NETWORK,
            Self::Lifecycle(_) => KIND_LIFECYCLE,
        }
    }

    /// Returns a reference to the inner [`TraceEventPayload`] regardless of variant.
    ///
    /// # Examples
    /// ```
    /// use serde_json::json;
    /// use trace_core::{TraceEvent, TraceEventPayload};
    /// use uuid::Uuid;
    ///
    /// let event = TraceEvent::Input(TraceEventPayload {
    ///     event_id: Uuid::nil(),
    ///     timestamp: 1_700_000_000_000,
    ///     seq: 2,
    ///     raw: json!({}),
    /// });
    /// assert_eq!(event.payload().seq, 2);
    /// ```
    pub fn payload(&self) -> &TraceEventPayload {
        match self {
            Self::Snapshot(payload)
            | Self::Mutation(payload)
            | Self::Input(payload)
            | Self::Console(payload)
            | Self::Network(payload)
            | Self::Lifecycle(payload) => payload,
        }
    }

    /// Reports whether this event represents a client console error or failed network request.
    ///
    /// # Examples
    /// ```
    /// use serde_json::json;
    /// use trace_core::{TraceEvent, TraceEventPayload};
    /// use uuid::Uuid;
    ///
    /// let console_err = TraceEvent::Console(TraceEventPayload {
    ///     event_id: Uuid::nil(),
    ///     timestamp: 1_700_000_000_000,
    ///     seq: 3,
    ///     raw: json!({ "data": { "payload": { "level": "error" } } }),
    /// });
    /// assert!(console_err.is_error());
    /// ```
    pub fn is_error(&self) -> bool {
        match self {
            Self::Console(payload) => {
                payload
                    .raw
                    .pointer(CONSOLE_LEVEL_POINTER)
                    .and_then(|value| value.as_str())
                    == Some(CONSOLE_ERROR_LEVEL)
            }
            Self::Network(payload) => {
                let not_ok = payload
                    .raw
                    .pointer(NETWORK_OK_POINTER)
                    .and_then(|value| value.as_bool())
                    == Some(false);
                if not_ok {
                    return true;
                }
                payload
                    .raw
                    .pointer(NETWORK_STATUS_POINTER)
                    .and_then(|value| value.as_u64())
                    .is_some_and(|status| status >= HTTP_ERROR_STATUS_MIN)
            }
            Self::Snapshot(_) | Self::Mutation(_) | Self::Input(_) | Self::Lifecycle(_) => false,
        }
    }
}
