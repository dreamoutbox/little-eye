import { type FormEvent, type MouseEvent, useCallback, useEffect, useState } from 'react';
import { ApiClientError, type DashboardApiClient } from '../api_client';
import { DEFAULT_PAGE_SIZE } from '../constants';
import {
  dateInputToUtcEndMs,
  dateInputToUtcStartMs,
  formatDurationMs,
  formatTimestamp,
  truncateAnonId,
} from '../formatters';
import type { SessionSummary } from '../types/session_summary';
import type { SessionsFilterParams } from '../types/sessions_filter_params';

const FIRST_PAGE = 1;

/**
 * Props for `SessionsListView`.
 */
export interface SessionsListViewProps {
  /** Configured API client used to list and delete sessions. */
  apiClient: DashboardApiClient;
  /** Callback invoked when the user selects a session to replay. */
  onSelectSession: (session: SessionSummary) => void;
  /** Callback invoked when the backend rejects requests with `401 Unauthorized`. */
  onUnauthorized: () => void;
}

/**
 * Paginated, filterable table of recorded sessions backed by `GET /v1/sessions`
 * with replay navigation and confirmed deletion (`DELETE /v1/sessions/:id`).
 *
 * @param props - API client, session selection callback, and unauthorized handler.
 * @example
 * ```tsx
 * <SessionsListView
 *   apiClient={client}
 *   onSelectSession={setSelectedSession}
 *   onUnauthorized={handleUnauthorized}
 * />
 * ```
 */
export function SessionsListView({
  apiClient,
  onSelectSession,
  onUnauthorized,
}: SessionsListViewProps) {
  const [items, setItems] = useState<SessionSummary[]>([]);
  const [page, setPage] = useState<number>(FIRST_PAGE);
  const [total, setTotal] = useState<number>(0);
  const [fromInput, setFromInput] = useState<string>('');
  const [toInput, setToInput] = useState<string>('');
  const [searchInput, setSearchInput] = useState<string>('');
  const [hasErrorsOnly, setHasErrorsOnly] = useState<boolean>(false);
  const [appliedFilters, setAppliedFilters] = useState<SessionsFilterParams>({});
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const loadSessions = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await apiClient.listSessions({
        page,
        page_size: DEFAULT_PAGE_SIZE,
        ...appliedFilters,
      });
      setItems(response.items);
      setTotal(response.total);
    } catch (error: unknown) {
      if (error instanceof ApiClientError && error.isUnauthorized()) {
        onUnauthorized();
      }
      const message = error instanceof Error ? error.message : 'Failed to load sessions.';
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  }, [apiClient, page, appliedFilters, onUnauthorized]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions, reloadNonce]);

  const handleApplyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedSearch = searchInput.trim();
    const nextFilters: SessionsFilterParams = {
      from: dateInputToUtcStartMs(fromInput),
      to: dateInputToUtcEndMs(toInput),
      has_errors: hasErrorsOnly ? true : undefined,
      search: trimmedSearch.length > 0 ? trimmedSearch : undefined,
    };
    setPage(FIRST_PAGE);
    setAppliedFilters(nextFilters);
  };

  const handleClearFilters = () => {
    setFromInput('');
    setToInput('');
    setSearchInput('');
    setHasErrorsOnly(false);
    setPage(FIRST_PAGE);
    setAppliedFilters({});
  };

  const handleDeleteClick = async (
    event: MouseEvent<HTMLButtonElement>,
    session: SessionSummary,
  ) => {
    event.stopPropagation();
    const confirmed = window.confirm(
      `Delete session ${session.session_id}? This hides the session immediately and schedules async event purge.`,
    );
    if (!confirmed) {
      return;
    }

    setDeletingSessionId(session.session_id);
    setErrorMessage(null);
    try {
      await apiClient.deleteSession(session.session_id);
      setReloadNonce((prev) => prev + 1);
    } catch (error: unknown) {
      if (error instanceof ApiClientError && error.isUnauthorized()) {
        onUnauthorized();
      }
      const message = error instanceof Error ? error.message : 'Failed to delete session.';
      setErrorMessage(message);
    } finally {
      setDeletingSessionId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / DEFAULT_PAGE_SIZE));

  return (
    <section className="sessions-view">
      <form className="card filter-bar" onSubmit={handleApplyFilters}>
        <label className="field-group search-field">
          <span>Search</span>
          <input
            type="search"
            aria-label="Search sessions"
            placeholder="Search user, anon ID, or session ID"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </label>

        <label className="field-group">
          <span>From (UTC)</span>
          <input
            type="date"
            aria-label="From date"
            value={fromInput}
            onChange={(event) => setFromInput(event.target.value)}
          />
        </label>

        <label className="field-group">
          <span>To (UTC)</span>
          <input
            type="date"
            aria-label="To date"
            value={toInput}
            onChange={(event) => setToInput(event.target.value)}
          />
        </label>

        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={hasErrorsOnly}
            onChange={(event) => setHasErrorsOnly(event.target.checked)}
          />
          <span>Has errors only</span>
        </label>

        <div className="filter-actions">
          <button type="submit" className="btn btn-primary">
            Apply
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleClearFilters}>
            Reset
          </button>
        </div>
      </form>

      {errorMessage ? (
        <div className="alert alert-error" role="alert">
          {errorMessage}
        </div>
      ) : null}

      <div className="card table-card">
        <div className="table-header-row">
          <h2>Recorded Sessions</h2>
          <span className="muted-text">{total} total</span>
        </div>

        {isLoading ? (
          <div className="loading-state">Loading sessions...</div>
        ) : items.length === 0 ? (
          <div className="empty-state">No sessions match the current filters.</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Session ID</th>
                  <th>Anon ID</th>
                  <th>User / Visitor</th>
                  <th>Started</th>
                  <th>Duration</th>
                  <th>Events</th>
                  <th>Errors</th>
                  <th>URL</th>
                  <th className="actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((session) => {
                  const hasUserId = Boolean(session.user_id && session.user_id.trim().length > 0);
                  const identityDisplay = hasUserId
                    ? (session.user_id as string)
                    : truncateAnonId(session.anon_id);
                  const isDeleting = deletingSessionId === session.session_id;

                  return (
                    <tr
                      key={session.session_id}
                      className="clickable-row"
                      onClick={() => onSelectSession(session)}
                    >
                      <td>
                        <code className="session-id-cell" title={session.session_id}>
                          {session.session_id}
                        </code>
                      </td>
                      <td>
                        <code className="session-id-cell" title={session.anon_id}>
                          {session.anon_id}
                        </code>
                      </td>
                      <td>
                        <span
                          className={`identity-cell ${hasUserId ? 'is-identified' : 'is-anonymous'}`}
                          title={session.anon_id}
                        >
                          {identityDisplay}
                        </span>
                      </td>
                      <td>{formatTimestamp(session.started_at)}</td>
                      <td>{formatDurationMs(session.started_at, session.ended_at)}</td>
                      <td>{session.event_count}</td>
                      <td>
                        <span
                          className={`badge ${
                            session.error_count > 0 ? 'badge-error' : 'badge-neutral'
                          }`}
                        >
                          {session.error_count}
                        </span>
                      </td>
                      <td className="url-cell" title={session.url}>
                        {session.url || '-'}
                      </td>
                      <td className="actions-col">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={(event) => {
                              event.stopPropagation();
                              onSelectSession(session);
                            }}
                          >
                            Replay
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={isDeleting}
                            onClick={(event) => void handleDeleteClick(event, session)}
                          >
                            {isDeleting ? 'Deleting...' : 'Delete'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="pagination-bar">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page <= FIRST_PAGE || isLoading}
            onClick={() => setPage((current) => Math.max(FIRST_PAGE, current - 1))}
          >
            Previous
          </button>
          <span className="muted-text">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page >= totalPages || isLoading}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </section>
  );
}
