/**
 * Summary metadata and resolved identity for a single recorded session returned by `api-server`.
 */
export interface SessionSummary {
  /** Unique identifier for the recorded session. */
  session_id: string;
  /** Client-generated anonymous browser identifier. */
  anon_id: string;
  /** Resolved authenticated user identifier, or `null` when anonymous. */
  user_id: string | null;
  /** Earliest event timestamp in Unix epoch milliseconds. */
  started_at: number;
  /** Latest event timestamp in Unix epoch milliseconds. */
  ended_at: number;
  /** Most recent page URL observed for the session. */
  url: string;
  /** Most recent browser user-agent observed for the session. */
  user_agent: string;
  /** Client IPv4 or IPv6 address resolved at ingestion. */
  ip_address: string;
  /** Total number of trace events recorded in the session. */
  event_count: number;
  /** Total number of error events recorded in the session. */
  error_count: number;
}
