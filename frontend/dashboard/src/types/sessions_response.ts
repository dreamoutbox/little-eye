import type { SessionSummary } from './session_summary';

/**
 * Paginated response payload returned by `GET /v1/sessions`.
 */
export interface SessionsResponse {
  /** Sessions matching the active query for the requested page. */
  items: SessionSummary[];
  /** 1-based page number returned. */
  page: number;
  /** Effective page size applied. */
  page_size: number;
  /** Total number of non-deleted sessions matching the active filters. */
  total: number;
}
