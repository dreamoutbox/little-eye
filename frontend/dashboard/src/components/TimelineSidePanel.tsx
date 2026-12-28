import { useMemo, useState } from 'react';
import { CONSOLE_WARN_LEVEL, HTTP_STATUS_ERROR_THRESHOLD } from '../constants';
import { InteractionAction } from '../enums/interaction_action';
import { LifecycleEventType } from '../enums/lifecycle_event_type';
import { TimelineEntryKind } from '../enums/timeline_entry_kind';
import { TimelineFilter } from '../enums/timeline_filter';
import { formatOffsetMs, formatWallClockTime } from '../formatters';
import { matchesTimeRange, parseTimeOfDayMs } from '../time_range_filter';
import type { TimelineEntry } from '../types/timeline_entry';

const FILTER_OPTIONS: ReadonlyArray<{ filter: TimelineFilter; label: string }> = [
  { filter: TimelineFilter.All, label: 'All' },
  { filter: TimelineFilter.Console, label: 'Console' },
  { filter: TimelineFilter.Network, label: 'Network' },
  { filter: TimelineFilter.Interactions, label: 'Interactions' },
  { filter: TimelineFilter.Lifecycle, label: 'Lifecycle' },
  { filter: TimelineFilter.Errors, label: 'Errors' },
];

const HTTP_REDIRECT_THRESHOLD = 300;

/**
 * Props for `TimelineSidePanel`.
 */
export interface TimelineSidePanelProps {
  /** Parsed console, network, and interaction entries for the active replay session. */
  entries: TimelineEntry[];
  /** Current replay playhead offset in milliseconds. */
  currentOffsetMs: number;
  /** Session start epoch timestamp (ms) used to show wall-clock playhead time. */
  sessionStartMs?: number | null;
  /** Callback invoked when the user clicks an entry to seek the player. */
  onSeek: (offsetMs: number) => void;
}

/**
 * Full-width Chrome DevTools-inspired panel displaying filterable console logs, network requests,
 * and user interactions synchronized with replay playback time.
 *
 * @param props - Timeline entries, playhead offset, optional start timestamp, and seek handler.
 * @example
 * ```tsx
 * <TimelineSidePanel entries={entries} currentOffsetMs={offsetMs} onSeek={handleSeek} />
 * ```
 */
export function TimelineSidePanel({
  entries,
  currentOffsetMs,
  sessionStartMs = null,
  onSeek,
}: TimelineSidePanelProps) {
  const [activeFilter, setActiveFilter] = useState<TimelineFilter>(TimelineFilter.All);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [timeFromInput, setTimeFromInput] = useState<string>('');
  const [timeToInput, setTimeToInput] = useState<string>('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const parsedFrom = useMemo(() => parseTimeOfDayMs(timeFromInput), [timeFromInput]);
  const parsedTo = useMemo(() => parseTimeOfDayMs(timeToInput), [timeToInput]);

  const counts = useMemo(() => countEntriesByFilter(entries), [entries]);

  const filteredEntries = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const startMs = parsedFrom.isValid ? parsedFrom.msOfDay : null;
    const endMs = parsedTo.isValid ? parsedTo.msOfDay : null;

    return entries.filter((entry) => {
      if (!matchesTimelineFilter(entry, activeFilter)) {
        return false;
      }
      if (!matchesTimeRange(entry.timestamp, startMs, endMs)) {
        return false;
      }
      if (normalizedQuery.length > 0 && !matchesSearchQuery(entry, normalizedQuery)) {
        return false;
      }
      return true;
    });
  }, [entries, activeFilter, searchQuery, parsedFrom, parsedTo]);

  const activeEntryId = useMemo(
    () => findLatestActiveEntryId(filteredEntries, currentOffsetMs),
    [filteredEntries, currentOffsetMs],
  );

  const hasActiveToolbarFilter =
    searchQuery.trim().length > 0 ||
    timeFromInput.trim().length > 0 ||
    timeToInput.trim().length > 0;

  const hasInvalidTimeInput = !parsedFrom.isValid || !parsedTo.isValid;

  const playheadWallTime =
    sessionStartMs !== null ? formatWallClockTime(sessionStartMs + currentOffsetMs) : null;

  const toggleExpanded = (entryId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(entryId)) {
        next.delete(entryId);
      } else {
        next.add(entryId);
      }
      return next;
    });
  };

  const clearToolbarFilters = () => {
    setSearchQuery('');
    setTimeFromInput('');
    setTimeToInput('');
  };

  return (
    <section className="devtools-panel" aria-label="Console and network timeline">
      <div className="devtools-tabbar">
        <div className="devtools-tabs" role="tablist" aria-label="Timeline filter">
          {FILTER_OPTIONS.map(({ filter, label }) => {
            const isSelected = activeFilter === filter;
            const isErrorsTab = filter === TimelineFilter.Errors && counts[filter] > 0;
            return (
              <button
                key={filter}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={[
                  'devtools-tab',
                  isSelected ? 'is-active' : '',
                  isErrorsTab ? 'has-errors' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setActiveFilter(filter)}
              >
                <span>{label}</span>
                <span className="devtools-tab-count">{counts[filter]}</span>
              </button>
            );
          })}
        </div>

        <div className="devtools-playhead" title="Current replay playhead">
          {playheadWallTime ? (
            <span className="devtools-playhead-wall">{playheadWallTime}</span>
          ) : null}
          <span className="devtools-playhead-offset">{formatOffsetMs(currentOffsetMs)}</span>
        </div>
      </div>

      <div className="devtools-toolbar">
        <div className="devtools-search-box">
          <SearchIcon />
          <input
            type="text"
            className="devtools-input devtools-search-input"
            placeholder="Filter text, URL, status, action..."
            aria-label="Filter logs"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
          {searchQuery ? (
            <button
              type="button"
              className="devtools-clear-icon"
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
            >
              &times;
            </button>
          ) : null}
        </div>

        <div className="devtools-time-range" role="group" aria-label="Time range filter">
          <span className="devtools-toolbar-label">Time</span>
          <input
            type="text"
            className={`devtools-input devtools-time-input ${!parsedFrom.isValid ? 'is-invalid' : ''}`}
            placeholder="09:00:00"
            aria-label="From time"
            title="Start local time (HH:MM or HH:MM:SS)"
            value={timeFromInput}
            onChange={(event) => setTimeFromInput(event.target.value)}
          />
          <span className="devtools-range-sep">-</span>
          <input
            type="text"
            className={`devtools-input devtools-time-input ${!parsedTo.isValid ? 'is-invalid' : ''}`}
            placeholder="09:20:00"
            aria-label="To time"
            title="End local time (HH:MM or HH:MM:SS)"
            value={timeToInput}
            onChange={(event) => setTimeToInput(event.target.value)}
          />
        </div>

        {hasActiveToolbarFilter ? (
          <button
            type="button"
            className="devtools-reset-btn"
            onClick={clearToolbarFilters}
          >
            Clear
          </button>
        ) : null}

        <div className="devtools-status-summary">
          {hasInvalidTimeInput ? (
            <span className="devtools-validation-msg">Use HH:MM or HH:MM:SS</span>
          ) : (
            <span>
              {filteredEntries.length} / {entries.length}
            </span>
          )}
        </div>
      </div>

      <div className="devtools-table-wrap">
        <div className="devtools-grid-head" aria-hidden="true">
          <span className="dt-col-icon" />
          <span className="dt-col-wall">Time</span>
          <span className="dt-col-offset">Offset</span>
          <span className="dt-col-type">Source</span>
          <span className="dt-col-msg">Message</span>
          <span className="dt-col-extra">Duration</span>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="devtools-empty">
            No matching console, network, interaction, or lifecycle events in this session.
          </div>
        ) : (
          <ul className="devtools-log-list">
            {filteredEntries.map((entry) => {
              const isActive = entry.id === activeEntryId;
              const isReached = entry.offsetMs <= currentOffsetMs;
              const isWarn =
                entry.kind === TimelineEntryKind.Console && entry.level === CONSOLE_WARN_LEVEL;
              const isExpanded = expandedIds.has(entry.id);
              const expandable = hasExpandableDetails(entry);

              const rowClasses = [
                'devtools-row',
                entry.isError ? 'is-error' : '',
                isWarn ? 'is-warn' : '',
                entry.kind === TimelineEntryKind.Interaction ? 'is-interaction' : '',
                entry.kind === TimelineEntryKind.Lifecycle ? 'is-lifecycle' : '',
                isReached ? 'is-reached' : 'is-upcoming',
                isActive ? 'is-current' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <li key={entry.id} className="devtools-list-item">
                  <div className={rowClasses}>
                    <button
                      type="button"
                      className="devtools-row-main"
                      onClick={() => onSeek(entry.offsetMs)}
                    >
                      <span className="dt-col-icon" aria-hidden="true">
                        <EntryGlyph entry={entry} isWarn={isWarn} />
                      </span>
                      <span className="dt-col-wall">{formatWallClockTime(entry.timestamp)}</span>
                      <span className="dt-col-offset">{formatOffsetMs(entry.offsetMs)}</span>
                      <span className="dt-col-type">
                        <span className={`dt-badge ${resolveBadgeClass(entry, isWarn)}`}>
                          {formatEntryBadge(entry)}
                        </span>
                      </span>
                      <span className="dt-col-msg">
                        <EntryMessage entry={entry} />
                      </span>
                      <span className="dt-col-extra">{formatRightColumn(entry)}</span>
                    </button>

                    {expandable ? (
                      <button
                        type="button"
                        className={`devtools-expand-btn ${isExpanded ? 'is-open' : ''}`}
                        aria-label={isExpanded ? 'Collapse details' : 'Expand details'}
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpanded(entry.id)}
                      >
                        &#9656;
                      </button>
                    ) : (
                      <span className="devtools-expand-spacer" aria-hidden="true" />
                    )}
                  </div>

                  {isExpanded ? <EntryDetails entry={entry} /> : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function EntryGlyph({ entry, isWarn }: { entry: TimelineEntry; isWarn: boolean }) {
  if (entry.isError) {
    return <span className="dt-glyph is-error">&times;</span>;
  }
  if (isWarn) {
    return <span className="dt-glyph is-warn">!</span>;
  }
  if (entry.kind === TimelineEntryKind.Network) {
    return <span className="dt-glyph is-network">&harr;</span>;
  }
  if (entry.kind === TimelineEntryKind.Interaction) {
    return <span className="dt-glyph is-interaction">&bull;</span>;
  }
  if (entry.kind === TimelineEntryKind.Lifecycle) {
    return <span className="dt-glyph is-lifecycle">&#8635;</span>;
  }
  return <span className="dt-glyph is-console">&rsaquo;</span>;
}

function EntryMessage({ entry }: { entry: TimelineEntry }) {
  if (entry.kind === TimelineEntryKind.Network) {
    const statusLabel = entry.status !== null && entry.status !== undefined ? String(entry.status) : 'ERR';
    const statusClass = resolveStatusClass(entry.status ?? null, entry.isError);
    return (
      <span className="dt-net-line">
        <span className={`dt-status ${statusClass}`}>{statusLabel}</span>
        <span className="dt-method">{entry.method ?? 'GET'}</span>
        <span className="dt-url">{entry.url ?? ''}</span>
        {entry.error ? <span className="dt-net-error">{entry.error}</span> : null}
      </span>
    );
  }

  return <span className="dt-text-msg">{entry.summary}</span>;
}

function EntryDetails({ entry }: { entry: TimelineEntry }) {
  if (entry.kind === TimelineEntryKind.Console) {
    const formatted = formatPrettyJson(entry.args ?? []);
    return <pre className="devtools-details">{formatted}</pre>;
  }

  if (entry.kind === TimelineEntryKind.Network) {
    const details = {
      transport: entry.transport,
      method: entry.method,
      url: entry.url,
      status: entry.status,
      ok: entry.ok,
      durationMs: entry.durationMs,
      error: entry.error,
      time: formatWallClockTime(entry.timestamp),
    };
    return <pre className="devtools-details">{JSON.stringify(details, null, 2)}</pre>;
  }

  if (entry.kind === TimelineEntryKind.Lifecycle) {
    const lifecycleDetails = {
      event: entry.lifecycleType,
      url: entry.url,
      time: formatWallClockTime(entry.timestamp),
      offset: formatOffsetMs(entry.offsetMs),
    };
    return <pre className="devtools-details">{JSON.stringify(lifecycleDetails, null, 2)}</pre>;
  }

  const interactionDetails = {
    action: entry.interactionAction,
    target: entry.targetLabel,
    value: entry.inputValue,
    nodeId: entry.targetNodeId,
    startOffset: formatOffsetMs(entry.offsetMs),
    endOffset: entry.endOffsetMs !== undefined ? formatOffsetMs(entry.endOffsetMs) : undefined,
  };
  return <pre className="devtools-details">{JSON.stringify(interactionDetails, null, 2)}</pre>;
}

function SearchIcon() {
  return (
    <svg className="devtools-search-icon" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <path
        fill="currentColor"
        d="M11.5 7a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0zm-.82 4.74a6 6 0 1 1 1.06-1.06l2.79 2.79a.75.75 0 1 1-1.06 1.06l-2.79-2.79z"
      />
    </svg>
  );
}

function matchesTimelineFilter(entry: TimelineEntry, filter: TimelineFilter): boolean {
  switch (filter) {
    case TimelineFilter.All:
      return true;
    case TimelineFilter.Console:
      return entry.kind === TimelineEntryKind.Console;
    case TimelineFilter.Network:
      return entry.kind === TimelineEntryKind.Network;
    case TimelineFilter.Interactions:
      return entry.kind === TimelineEntryKind.Interaction;
    case TimelineFilter.Lifecycle:
      return entry.kind === TimelineEntryKind.Lifecycle;
    case TimelineFilter.Errors:
      return entry.isError;
  }
}

function matchesSearchQuery(entry: TimelineEntry, query: string): boolean {
  const haystackParts = [
    entry.summary,
    formatEntryBadge(entry),
    formatWallClockTime(entry.timestamp),
    formatOffsetMs(entry.offsetMs),
    entry.url ?? '',
    entry.method ?? '',
    entry.status !== null && entry.status !== undefined ? String(entry.status) : '',
    entry.error ?? '',
    entry.targetLabel ?? '',
    entry.inputValue ?? '',
    entry.lifecycleType ?? '',
  ];
  return haystackParts.join(' ').toLowerCase().includes(query);
}

function findLatestActiveEntryId(entries: TimelineEntry[], currentOffsetMs: number): string | null {
  let latestId: string | null = null;
  for (const entry of entries) {
    if (entry.offsetMs <= currentOffsetMs) {
      latestId = entry.id;
    } else {
      break;
    }
  }
  return latestId;
}

function countEntriesByFilter(entries: TimelineEntry[]): Record<TimelineFilter, number> {
  let consoleCount = 0;
  let networkCount = 0;
  let interactionCount = 0;
  let lifecycleCount = 0;
  let errorCount = 0;

  for (const entry of entries) {
    if (entry.kind === TimelineEntryKind.Console) {
      consoleCount += 1;
    } else if (entry.kind === TimelineEntryKind.Network) {
      networkCount += 1;
    } else if (entry.kind === TimelineEntryKind.Interaction) {
      interactionCount += 1;
    } else if (entry.kind === TimelineEntryKind.Lifecycle) {
      lifecycleCount += 1;
    }
    if (entry.isError) {
      errorCount += 1;
    }
  }

  return {
    [TimelineFilter.All]: entries.length,
    [TimelineFilter.Console]: consoleCount,
    [TimelineFilter.Network]: networkCount,
    [TimelineFilter.Interactions]: interactionCount,
    [TimelineFilter.Lifecycle]: lifecycleCount,
    [TimelineFilter.Errors]: errorCount,
  };
}

function formatEntryBadge(entry: TimelineEntry): string {
  if (entry.kind === TimelineEntryKind.Console) {
    return `console.${entry.level ?? 'log'}`;
  }
  if (entry.kind === TimelineEntryKind.Network) {
    return entry.transport ? `net:${entry.transport}` : 'network';
  }
  if (entry.kind === TimelineEntryKind.Lifecycle) {
    if (entry.lifecycleType === LifecycleEventType.PageReload) {
      return 'page.reload';
    }
    return 'lifecycle';
  }
  return entry.interactionAction ?? InteractionAction.Click;
}

function resolveBadgeClass(entry: TimelineEntry, isWarn: boolean): string {
  if (entry.isError) {
    return 'is-error';
  }
  if (isWarn) {
    return 'is-warn';
  }
  if (entry.kind === TimelineEntryKind.Network) {
    return 'is-network';
  }
  if (entry.kind === TimelineEntryKind.Interaction) {
    return 'is-interaction';
  }
  if (entry.kind === TimelineEntryKind.Lifecycle) {
    return 'is-lifecycle';
  }
  return 'is-console';
}

function resolveStatusClass(status: number | null, isError: boolean): string {
  if (isError || status === null || status >= HTTP_STATUS_ERROR_THRESHOLD) {
    return 'is-error';
  }
  if (status >= HTTP_REDIRECT_THRESHOLD) {
    return 'is-warn';
  }
  return 'is-ok';
}

function formatRightColumn(entry: TimelineEntry): string {
  if (entry.kind === TimelineEntryKind.Network && entry.durationMs !== undefined) {
    return `${Math.round(entry.durationMs)}ms`;
  }
  if (
    entry.kind === TimelineEntryKind.Interaction &&
    entry.endOffsetMs !== undefined &&
    entry.endOffsetMs > entry.offsetMs
  ) {
    return `${Math.round(entry.endOffsetMs - entry.offsetMs)}ms`;
  }
  return '';
}

function hasExpandableDetails(entry: TimelineEntry): boolean {
  if (entry.kind === TimelineEntryKind.Network) {
    return true;
  }
  if (entry.kind === TimelineEntryKind.Interaction) {
    return true;
  }
  if (entry.kind === TimelineEntryKind.Lifecycle) {
    return true;
  }
  return Array.isArray(entry.args) && entry.args.length > 0;
}

function formatPrettyJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
