/**
 * Query parameters supported by `GET /v1/sessions`.
 */
export interface SessionsFilterParams {
  /** 1-based page number. */
  page?: number;
  /** Number of items per page. */
  page_size?: number;
  /** Inclusive lower bound on `started_at` in Unix epoch milliseconds. */
  from?: number;
  /** Inclusive upper bound on `started_at` in Unix epoch milliseconds. */
  to?: number;
  /** When set, restricts results to sessions with (`true`) or without (`false`) errors. */
  has_errors?: boolean;
  /** Case-insensitive search string matching `session_id`, `anon_id`, or `user_id`. */
  search?: string;
}
