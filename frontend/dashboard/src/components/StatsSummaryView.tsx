import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, type DashboardApiClient } from '../api_client';
import type { StatsSummaryResponse } from '../types/stats_summary_response';

const PERCENTAGE_MULTIPLIER = 100;
const PERCENTAGE_DECIMALS = 1;

/**
 * Props for `StatsSummaryView`.
 */
export interface StatsSummaryViewProps {
  /** Configured API client used to fetch aggregate session statistics. */
  apiClient: DashboardApiClient;
  /** Callback invoked when the backend rejects requests with `401 Unauthorized`. */
  onUnauthorized: () => void;
}

/**
 * Displays aggregate session KPI cards and daily volume/error bars from `GET /v1/stats/summary`.
 *
 * @param props - API client and unauthorized callback.
 * @example
 * ```tsx
 * <StatsSummaryView apiClient={client} onUnauthorized={handleUnauthorized} />
 * ```
 */
export function StatsSummaryView({ apiClient, onUnauthorized }: StatsSummaryViewProps) {
  const [stats, setStats] = useState<StatsSummaryResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await apiClient.getStatsSummary();
      setStats(response);
    } catch (error: unknown) {
      if (error instanceof ApiClientError && error.isUnauthorized()) {
        onUnauthorized();
      }
      const message = error instanceof Error ? error.message : 'Failed to load stats summary.';
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  }, [apiClient, onUnauthorized]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  if (isLoading) {
    return <div className="card loading-state">Loading summary metrics...</div>;
  }

  if (errorMessage) {
    return (
      <div className="alert alert-error" role="alert">
        {errorMessage}
      </div>
    );
  }

  if (!stats) {
    return <div className="card empty-state">No summary statistics available.</div>;
  }

  const maxDailySessions = Math.max(
    1,
    ...stats.sessions_per_day.map((dayStats) => dayStats.sessions),
  );
  const formattedErrorRate = `${(stats.error_rate * PERCENTAGE_MULTIPLIER).toFixed(
    PERCENTAGE_DECIMALS,
  )}%`;

  return (
    <section className="stats-view">
      <div className="stats-header">
        <h2>Aggregate Summary</h2>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadStats()}>
          Refresh
        </button>
      </div>

      <div className="kpi-grid">
        <div className="card kpi-card">
          <span className="kpi-label">Total Sessions</span>
          <strong className="kpi-value">{stats.total_sessions.toLocaleString()}</strong>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Total Events</span>
          <strong className="kpi-value">{stats.total_events.toLocaleString()}</strong>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Sessions With Errors</span>
          <strong className="kpi-value">{stats.sessions_with_errors.toLocaleString()}</strong>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Error Rate</span>
          <strong className="kpi-value">{formattedErrorRate}</strong>
        </div>
      </div>

      <div className="card table-card">
        <h3>Sessions Per Day (UTC)</h3>
        {stats.sessions_per_day.length === 0 ? (
          <div className="empty-state">No daily session activity recorded yet.</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Sessions</th>
                  <th>With Errors</th>
                  <th>Volume</th>
                </tr>
              </thead>
              <tbody>
                {stats.sessions_per_day.map((entry) => {
                  const totalWidthPct = Math.round(
                    (entry.sessions / maxDailySessions) * PERCENTAGE_MULTIPLIER,
                  );
                  const errorWidthPct = Math.round(
                    (entry.error_sessions / maxDailySessions) * PERCENTAGE_MULTIPLIER,
                  );

                  return (
                    <tr key={entry.day}>
                      <td>{entry.day}</td>
                      <td>{entry.sessions}</td>
                      <td>{entry.error_sessions}</td>
                      <td className="bar-cell">
                        <div className="bar-track" aria-hidden="true">
                          <div className="bar-fill-total" style={{ width: `${totalWidthPct}%` }} />
                          <div className="bar-fill-error" style={{ width: `${errorWidthPct}%` }} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
