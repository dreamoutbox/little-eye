import { ApiClientError } from './api_client_error';
import {
  API_PATH_SESSIONS,
  API_PATH_STATS_SUMMARY,
  DEFAULT_PAGE_SIZE,
  HEADER_API_KEY,
  HTTP_STATUS_UNAUTHORIZED,
} from './constants';
import type { DeleteSessionResponse } from './types/delete_session_response';
import type { SessionEventsResponse } from './types/session_events_response';
import type { SessionsFilterParams } from './types/sessions_filter_params';
import type { SessionsResponse } from './types/sessions_response';
import type { StatsSummaryResponse } from './types/stats_summary_response';

export { ApiClientError } from './api_client_error';

/**
 * Typed HTTP client for `api-server` endpoints, attaching `X-API-Key` to every request.
 */
export class DashboardApiClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchImpl?: typeof fetch;

  /**
   * Creates a new `DashboardApiClient`.
   *
   * @param baseUrl - Base URL of `api-server` (e.g. `http://localhost:3002`).
   * @param apiKey - Static `X-API-Key` secret configured in dashboard Settings.
   * @param fetchImpl - Optional custom `fetch` implementation for testing.
   * @example
   * ```ts
   * const client = new DashboardApiClient('http://localhost:3002', 'dev-api-key-change-me');
   * const page = await client.listSessions({ page: 1 });
   * ```
   */
  constructor(baseUrl: string, apiKey: string, fetchImpl?: typeof fetch) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
  }

  /**
   * Fetches a paginated, optionally filtered list of sessions from `GET /v1/sessions`.
   *
   * @param params - Optional pagination, date range, and error filter parameters.
   * @returns Paginated `SessionsResponse` payload.
   * @throws {ApiClientError} When the request fails or `api-server` returns a non-2xx status.
   */
  async listSessions(params: SessionsFilterParams = {}): Promise<SessionsResponse> {
    const query = buildSessionsQueryString(params);
    const path = query.length > 0 ? `${API_PATH_SESSIONS}?${query}` : API_PATH_SESSIONS;
    return this.request<SessionsResponse>(path, { method: 'GET' });
  }

  /**
   * Fetches the ordered rrweb replay event stream from `GET /v1/sessions/:id/events`.
   *
   * @param sessionId - Target session UUID.
   * @returns Ordered `SessionEventsResponse` containing raw rrweb events.
   * @throws {ApiClientError} When the session is missing, unauthorized, or fails to load.
   */
  async getSessionEvents(sessionId: string): Promise<SessionEventsResponse> {
    const encodedId = encodeURIComponent(sessionId);
    return this.request<SessionEventsResponse>(`${API_PATH_SESSIONS}/${encodedId}/events`, {
      method: 'GET',
    });
  }

  /**
   * Fetches aggregate KPIs and daily session counts from `GET /v1/stats/summary`.
   *
   * @returns Aggregate `StatsSummaryResponse` payload.
   * @throws {ApiClientError} When unauthorized or the server query fails.
   */
  async getStatsSummary(): Promise<StatsSummaryResponse> {
    return this.request<StatsSummaryResponse>(API_PATH_STATS_SUMMARY, { method: 'GET' });
  }

  /**
   * Soft-deletes a session and schedules async event purge via `DELETE /v1/sessions/:id`.
   *
   * @param sessionId - Target session UUID to delete.
   * @returns Deletion acknowledgement payload.
   * @throws {ApiClientError} When unauthorized, missing, or deletion fails.
   */
  async deleteSession(sessionId: string): Promise<DeleteSessionResponse> {
    const encodedId = encodeURIComponent(sessionId);
    return this.request<DeleteSessionResponse>(`${API_PATH_SESSIONS}/${encodedId}`, {
      method: 'DELETE',
    });
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const fetchFn = this.fetchImpl ?? globalThis.fetch;
    const url = `${this.baseUrl}${path}`;
    const headers = new Headers(init.headers);
    headers.set(HEADER_API_KEY, this.apiKey);

    let response: Response;
    try {
      response = await fetchFn(url, { ...init, headers });
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Network request failed';
      throw new ApiClientError(0, `Failed to reach API server (${detail})`);
    }

    if (!response.ok) {
      throw await buildHttpError(response);
    }

    return (await response.json()) as T;
  }
}

function buildSessionsQueryString(params: SessionsFilterParams): string {
  const searchParams = new URLSearchParams();
  if (params.page !== undefined) {
    searchParams.set('page', String(params.page));
  }
  searchParams.set('page_size', String(params.page_size ?? DEFAULT_PAGE_SIZE));
  if (params.from !== undefined) {
    searchParams.set('from', String(params.from));
  }
  if (params.to !== undefined) {
    searchParams.set('to', String(params.to));
  }
  if (params.has_errors !== undefined) {
    searchParams.set('has_errors', String(params.has_errors));
  }
  const trimmedSearch = params.search?.trim();
  if (trimmedSearch) {
    searchParams.set('search', trimmedSearch);
  }
  return searchParams.toString();
}

async function buildHttpError(response: Response): Promise<ApiClientError> {
  const serverMessage = await tryReadServerError(response);
  if (response.status === HTTP_STATUS_UNAUTHORIZED) {
    return new ApiClientError(
      HTTP_STATUS_UNAUTHORIZED,
      'Unauthorized (401): Verify your X-API-Key in Settings.',
    );
  }

  const fallback = `API request failed with HTTP ${response.status}`;
  return new ApiClientError(response.status, serverMessage ?? fallback);
}

async function tryReadServerError(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body?.error === 'string' && body.error.trim().length > 0) {
      return body.error;
    }
    return null;
  } catch {
    return null;
  }
}
