import type { DailyStats } from './daily_stats';

/**
 * Aggregate session statistics returned by `GET /v1/stats/summary`.
 */
export interface StatsSummaryResponse {
  /** Total number of non-deleted sessions. */
  total_sessions: number;
  /** Total number of trace events across non-deleted sessions. */
  total_events: number;
  /** Number of non-deleted sessions containing at least one error event. */
  sessions_with_errors: number;
  /** Fraction of sessions with errors (`0.0` when `total_sessions === 0`). */
  error_rate: number;
  /** Daily session and error breakdown ordered ascending by UTC date. */
  sessions_per_day: DailyStats[];
}
