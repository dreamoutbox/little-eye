/**
 * Ordered replay event stream returned by `GET /v1/sessions/:id/events`.
 */
export interface SessionEventsResponse {
  /** Unique identifier of the requested session. */
  session_id: string;
  /** Raw rrweb JSON event objects ordered chronologically. */
  events: unknown[];
}
