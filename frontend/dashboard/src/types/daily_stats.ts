/**
 * Per-day session volume and error session count in UTC.
 */
export interface DailyStats {
  /** UTC calendar date formatted as `YYYY-MM-DD`. */
  day: string;
  /** Number of non-deleted sessions started on this UTC date. */
  sessions: number;
  /** Number of non-deleted sessions on this UTC date with at least one error event. */
  error_sessions: number;
}
