import type { WireTraceEvent } from './wire_trace_event';

/**
 * Batch payload posted to `POST /v1/trace` matching `trace_core::IngestBatchRequest`.
 */
export interface IngestBatchPayload {
  /** Active session UUID persisted in `sessionStorage`. */
  session_id: string;
  /** Browser-scoped anonymous UUID persisted in `localStorage`. */
  anon_id: string;
  /** Authenticated user ID set via `identify()`, or `null` while anonymous. */
  user_id: string | null;
  /** Page URL where the batch was emitted, if available. */
  url: string | null;
  /** Browser `navigator.userAgent` string, if available. */
  user_agent: string | null;
  /** Ordered trace events buffered since the previous flush. */
  events: WireTraceEvent[];
}
