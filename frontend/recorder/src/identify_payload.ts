/**
 * Alias payload posted to `POST /v1/identify` matching `ingest_server::IdentifyRequest`.
 */
export interface IdentifyPayload {
  /** Active session UUID if a session is currently open. */
  session_id: string | null;
  /** Browser-scoped anonymous UUID being aliased. */
  anon_id: string;
  /** Application-supplied authenticated user identifier. */
  user_id: string;
  /** Client Unix epoch timestamp in milliseconds when `identify()` was invoked. */
  timestamp: number;
}
