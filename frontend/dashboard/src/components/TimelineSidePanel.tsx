import { useMemo, useState } from 'react';
import { TimelineEntryKind } from '../enums/timeline_entry_kind';
import { TimelineFilter } from '../enums/timeline_filter';
import { formatOffsetMs } from '../formatters';
import type { TimelineEntry } from '../types/timeline_entry';

const FILTER_OPTIONS: ReadonlyArray<{ filter: TimelineFilter; label: string }> = [
  { filter: TimelineFilter.All, label: 'All' },
  { filter: TimelineFilter.Console, label: 'Console' },
  { filter: TimelineFilter.Network, label: 'Network' },
  { filter: TimelineFilter.Errors, label: 'Errors' },
];

/**
 * Props for `TimelineSidePanel`.
 */
export interface TimelineSidePanelProps {
  /** Parsed console and network entries for the active replay session. */
  entries: TimelineEntry[];
  /** Current replay playhead offset in milliseconds. */
  currentOffsetMs: number;
  /** Callback invoked when the user clicks an entry to seek the player. */
  onSeek: (offsetMs: number) => void;
}

/**
 * Displays filterable console and network telemetry synchronized with replay playback time.
 *
 * @param props - Timeline entries, current playhead offset, and seek handler.
 * @example
 * ```tsx
 * <TimelineSidePanel entries={entries} currentOffsetMs={offsetMs} onSeek={handleSeek} />
 * ```
 */
export function TimelineSidePanel({
  entries,
  currentOffsetMs,
  onSeek,
}: TimelineSidePanelProps) {
  const [activeFilter, setActiveFilter] = useState<TimelineFilter>(TimelineFilter.All);

  const filteredEntries = useMemo(
    () => entries.filter((entry) => matchesTimelineFilter(entry, activeFilter)),
    [entries, activeFilter],
  );

  const activeEntryId = useMemo(
    () => findLatestActiveEntryId(filteredEntries, currentOffsetMs),
    [filteredEntries, currentOffsetMs],
  );

  const counts = useMemo(() => countEntriesByFilter(entries), [entries]);

  return (
    <aside className="timeline-panel" aria-label="Console and network timeline">
      <div className="timeline-panel-header">
        <div>
          <h3 className="panel-title">Console &amp; Network</h3>
          <span className="muted-text">Playhead: {formatOffsetMs(currentOffsetMs)}</span>
        </div>
        <div className="filter-pills" role="tablist" aria-label="Timeline filter">
          {FILTER_OPTIONS.map(({ filter, label }) => {
            const isSelected = activeFilter === filter;
            return (
              <button
                key={filter}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`pill-button ${isSelected ? 'is-active' : ''}`}
                onClick={() => setActiveFilter(filter)}
              >
                {label} ({counts[filter]})
              </button>
            );
          })}
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="empty-state timeline-empty">
          No matching console or network events in this session.
        </div>
      ) : (
        <ul className="timeline-list">
          {filteredEntries.map((entry) => {
            const isActive = entry.id === activeEntryId;
            const isReached = entry.offsetMs <= currentOffsetMs;
            const itemClasses = [
              'timeline-item',
              entry.isError ? 'is-error' : '',
              isReached ? 'is-reached' : 'is-upcoming',
              isActive ? 'is-current' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <li key={entry.id}>
                <button
                  type="button"
                  className={itemClasses}
                  onClick={() => onSeek(entry.offsetMs)}
                >
                  <div className="timeline-item-meta">
                    <span className="timeline-offset">{formatOffsetMs(entry.offsetMs)}</span>
                    <span className={`badge ${entry.isError ? 'badge-error' : 'badge-neutral'}`}>
                      {formatEntryBadge(entry)}
                    </span>
                  </div>
                  <div className="timeline-item-summary">{entry.summary}</div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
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
    case TimelineFilter.Errors:
      return entry.isError;
  }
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
  let errorCount = 0;

  for (const entry of entries) {
    if (entry.kind === TimelineEntryKind.Console) {
      consoleCount += 1;
    } else if (entry.kind === TimelineEntryKind.Network) {
      networkCount += 1;
    }
    if (entry.isError) {
      errorCount += 1;
    }
  }

  return {
    [TimelineFilter.All]: entries.length,
    [TimelineFilter.Console]: consoleCount,
    [TimelineFilter.Network]: networkCount,
    [TimelineFilter.Errors]: errorCount,
  };
}

function formatEntryBadge(entry: TimelineEntry): string {
  if (entry.kind === TimelineEntryKind.Console) {
    return `console.${entry.level ?? 'log'}`;
  }
  return entry.transport ? `net:${entry.transport}` : 'network';
}
