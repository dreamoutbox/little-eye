import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiClientError, type DashboardApiClient } from '../api_client';
import { parseTimelineEntries } from '../event_timeline_parser';
import { formatDurationMs, formatTimestamp, truncateAnonId } from '../formatters';
import type { RrwebPlayerHandle } from '../types/rrweb_player_handle';
import type { SessionSummary } from '../types/session_summary';
import { RrwebPlayerWidget } from './RrwebPlayerWidget';
import { TimelineSidePanel } from './TimelineSidePanel';

/**
 * Props for `SessionReplayView`.
 */
export interface SessionReplayViewProps {
  /** Configured API client for fetching session events. */
  apiClient: DashboardApiClient;
  /** Target session UUID to load and replay. */
  sessionId: string;
  /** Optional session summary metadata already known from the sessions table. */
  initialSession?: SessionSummary | null;
  /** Callback to return to the sessions list view. */
  onBack: () => void;
  /** Callback invoked when the backend rejects requests with `401 Unauthorized`. */
  onUnauthorized: () => void;
}

/**
 * Fetches `GET /v1/sessions/:id/events` and renders `RrwebPlayerWidget` alongside
 * the synchronized `TimelineSidePanel`.
 *
 * @param props - API client, session identifier, optional summary metadata, and callbacks.
 * @example
 * ```tsx
 * <SessionReplayView
 *   apiClient={client}
 *   sessionId={selected.session_id}
 *   initialSession={selected}
 *   onBack={() => setSelected(null)}
 *   onUnauthorized={handleUnauthorized}
 * />
 * ```
 */
export function SessionReplayView({
  apiClient,
  sessionId,
  initialSession,
  onBack,
  onUnauthorized,
}: SessionReplayViewProps) {
  const [events, setEvents] = useState<unknown[]>([]);
  const [sessionMeta, setSessionMeta] = useState<SessionSummary | null>(initialSession ?? null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [currentOffsetMs, setCurrentOffsetMs] = useState<number>(0);
  const playerHandleRef = useRef<RrwebPlayerHandle | null>(null);

  useEffect(() => {
    setSessionMeta(initialSession ?? null);
  }, [initialSession]);

  useEffect(() => {
    let isCancelled = false;
    setIsLoading(true);
    setErrorMessage(null);
    setCurrentOffsetMs(0);

    const eventsPromise = apiClient.getSessionEvents(sessionId);
    const metaPromise = initialSession
      ? Promise.resolve<SessionSummary | null>(initialSession)
      : apiClient
          .listSessions({ search: sessionId, page_size: 1 })
          .then((res) => res.items.find((item) => item.session_id === sessionId) ?? null)
          .catch(() => null);

    Promise.all([eventsPromise, metaPromise])
      .then(([response, resolvedMeta]) => {
        if (isCancelled) {
          return;
        }
        setEvents(response.events);
        if (resolvedMeta) {
          setSessionMeta(resolvedMeta);
        }
      })
      .catch((error: unknown) => {
        if (isCancelled) {
          return;
        }
        if (error instanceof ApiClientError && error.isUnauthorized()) {
          onUnauthorized();
        }
        const message =
          error instanceof Error ? error.message : 'Failed to load session replay events.';
        setErrorMessage(message);
      })
      .finally(() => {
        if (!isCancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [apiClient, sessionId, initialSession, onUnauthorized]);

  const timelineEntries = useMemo(() => parseTimelineEntries(events), [events]);

  const sessionStartMs = useMemo(() => resolveFirstEventTimestamp(events, sessionMeta), [events, sessionMeta]);

  const handleSeek = useCallback((offsetMs: number) => {
    setCurrentOffsetMs(offsetMs);
    playerHandleRef.current?.seekToMs(offsetMs);
  }, []);

  const identityLabel = resolveIdentityLabel(sessionMeta);

  return (
    <section className="replay-view">
      <div className="replay-header card">
        <div className="replay-header-top">
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            &larr; Back to Sessions
          </button>
          <div className="replay-meta-badges">
            <span className="badge badge-neutral">{events.length} events</span>
            {sessionMeta ? (
              <span
                className={`badge ${
                  sessionMeta.error_count > 0 ? 'badge-error' : 'badge-neutral'
                }`}
              >
                {sessionMeta.error_count} errors
              </span>
            ) : null}
          </div>
        </div>

        <div className="replay-meta-grid">
          <div>
            <span className="meta-label">Session</span>
            <code className="meta-value">{sessionId}</code>
          </div>
          {sessionMeta ? (
            <>
              <div>
                <span className="meta-label">Anon ID</span>
                <code className="meta-value">{sessionMeta.anon_id}</code>
              </div>
              <div>
                <span className="meta-label">Identity</span>
                <span className="meta-value" title={sessionMeta.anon_id}>
                  {identityLabel}
                </span>
              </div>
              <div>
                <span className="meta-label">Started</span>
                <span className="meta-value">{formatTimestamp(sessionMeta.started_at)}</span>
              </div>
              <div>
                <span className="meta-label">Duration</span>
                <span className="meta-value">
                  {formatDurationMs(sessionMeta.started_at, sessionMeta.ended_at)}
                </span>
              </div>
              <div className="meta-url">
                <span className="meta-label">URL</span>
                <span className="meta-value">{sessionMeta.url || '-'}</span>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {isLoading ? (
        <div className="card loading-state">Loading session replay events...</div>
      ) : null}

      {errorMessage ? (
        <div className="alert alert-error" role="alert">
          {errorMessage}
        </div>
      ) : null}

      {!isLoading && !errorMessage ? (
        <div className="replay-workspace">
          <div className="replay-stage">
            <RrwebPlayerWidget
              ref={playerHandleRef}
              events={events}
              timelineEntries={timelineEntries}
              onTimeUpdate={setCurrentOffsetMs}
            />
          </div>
          <TimelineSidePanel
            entries={timelineEntries}
            currentOffsetMs={currentOffsetMs}
            sessionStartMs={sessionStartMs}
            onSeek={handleSeek}
          />
        </div>
      ) : null}
    </section>
  );
}

function resolveFirstEventTimestamp(
  events: unknown[],
  sessionMeta: SessionSummary | null,
): number | null {
  const first = events[0];
  if (typeof first === 'object' && first !== null && 'timestamp' in first) {
    const ts = (first as { timestamp: unknown }).timestamp;
    if (typeof ts === 'number' && Number.isFinite(ts)) {
      return ts;
    }
  }
  return sessionMeta?.started_at ?? null;
}

function resolveIdentityLabel(session?: SessionSummary | null): string {
  if (!session) {
    return '-';
  }
  if (session.user_id && session.user_id.trim().length > 0) {
    return session.user_id;
  }
  return truncateAnonId(session.anon_id);
}
