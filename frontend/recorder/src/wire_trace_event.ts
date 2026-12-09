import type { TraceEventKind } from './enums/trace_event_kind';

/**
 * Single trace event envelope matching `trace_core::TraceEvent` JSON wire format.
 */
export interface WireTraceEvent {
  /** Event category discriminant (`kind` tag in `trace_core::TraceEvent`). */
  kind: TraceEventKind;
  /** Unique UUID v4 identifier for this event. */
  event_id: string;
  /** Client Unix epoch timestamp in milliseconds. */
  timestamp: number;
  /** Monotonic per-session sequence counter used to break timestamp ties. */
  seq: number;
  /** Original rrweb event JSON preserved verbatim for replay fidelity. */
  raw: unknown;
}
