import { useMemo, useRef, useState, type PointerEvent } from 'react';
import { PLAYBACK_SPEED_OPTIONS } from '../constants';
import { TimelineEntryKind } from '../enums/timeline_entry_kind';
import { formatClockTime, formatShortDuration } from '../formatters';
import { buildActiveTimeline, realToScrubberMs, scrubberToRealMs } from '../replay_activity';
import type { InactivePeriod } from '../types/inactive_period';
import type { TimelineEntry } from '../types/timeline_entry';

interface ScrubPreview {
  ratio: number;
  offsetMs: number;
}

const TOOLTIP_EDGE_MIN_PCT = 3;
const TOOLTIP_EDGE_MAX_PCT = 97;

/**
 * Props for `ReplayController`.
 */
export interface ReplayControllerProps {
  /** Whether replay is actively advancing. */
  isPlaying: boolean;
  /** Current playhead offset in milliseconds. */
  currentOffsetMs: number;
  /** Total duration of the recorded session in milliseconds. */
  totalDurationMs: number;
  /** Session start epoch timestamp (ms) used to display actual wall-clock times. */
  sessionStartMs: number | null;
  /** Active normal playback speed multiplier (`1`, `2`, `4`, or `8`). */
  speed: number;
  /** Whether idle gaps are jumped over immediately during playback and omitted on the seek bar. */
  skipInactive: boolean;
  /** Whether the player wrapper is currently in fullscreen mode. */
  isFullscreen: boolean;
  /** Precomputed inactive intervals to omit (when skipping) or shade (when not skipping). */
  inactivePeriods: ReadonlyArray<InactivePeriod>;
  /** Timeline entries rendered as subtle tick markers along the scrubber. */
  timelineEntries: ReadonlyArray<TimelineEntry>;
  /** Transient label shown briefly after jumping over an idle gap. */
  skipNotice: string | null;
  /** Toggle play/pause state. */
  onTogglePlay: () => void;
  /** Seek directly to an offset in milliseconds. */
  onSeek: (offsetMs: number) => void;
  /** Change the normal playback speed multiplier. */
  onSpeedChange: (speed: number) => void;
  /** Toggle immediate idle-gap jumping and scrubber compression. */
  onToggleSkipInactive: () => void;
  /** Toggle fullscreen presentation for the replay container. */
  onToggleFullscreen: () => void;
}

/**
 * Custom playback controller bar replacing `rrweb-player`'s built-in controller so speed
 * selection always drives normal replay speed, `skip inactive` performs immediate jumps
 * and omits idle gaps from the seek bar, and the scrubber displays wall-clock times with
 * a YouTube-style hover/drag tooltip.
 *
 * @param props - Playback state, timeline markers, and control callbacks.
 * @example
 * ```tsx
 * <ReplayController isPlaying={false} currentOffsetMs={0} totalDurationMs={10000} sessionStartMs={...} ... />
 * ```
 */
export function ReplayController({
  isPlaying,
  currentOffsetMs,
  totalDurationMs,
  sessionStartMs,
  speed,
  skipInactive,
  isFullscreen,
  inactivePeriods,
  timelineEntries,
  skipNotice,
  onTogglePlay,
  onSeek,
  onSpeedChange,
  onToggleSkipInactive,
  onToggleFullscreen,
}: ReplayControllerProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<boolean>(false);
  const [scrubPreview, setScrubPreview] = useState<ScrubPreview | null>(null);

  const safeDuration = Math.max(0, totalDurationMs);
  const clampedOffset = Math.min(Math.max(0, currentOffsetMs), safeDuration);

  const activeTimeline = useMemo(
    () => buildActiveTimeline(safeDuration, inactivePeriods),
    [safeDuration, inactivePeriods],
  );

  const compressIdle = skipInactive && inactivePeriods.length > 0 && activeTimeline.totalActiveMs > 0;
  const axisDurationMs = compressIdle ? activeTimeline.totalActiveMs : safeDuration;

  const toScrubberPercent = (realOffsetMs: number): number => {
    if (axisDurationMs <= 0) {
      return 0;
    }
    const axisMs = compressIdle
      ? realToScrubberMs(realOffsetMs, activeTimeline.segments, activeTimeline.totalActiveMs)
      : Math.min(Math.max(0, realOffsetMs), safeDuration);
    return Math.min(100, Math.max(0, (axisMs / axisDurationMs) * 100));
  };

  const axisOffsetMs = compressIdle
    ? realToScrubberMs(clampedOffset, activeTimeline.segments, activeTimeline.totalActiveMs)
    : clampedOffset;
  const progressPercent = toScrubberPercent(clampedOffset);

  const endLabelOffsetMs =
    compressIdle && activeTimeline.segments.length > 0
      ? activeTimeline.segments[activeTimeline.segments.length - 1].endMs
      : safeDuration;

  const formatPositionLabel = (offsetMs: number): string => {
    if (sessionStartMs !== null && Number.isFinite(sessionStartMs)) {
      return formatClockTime(sessionStartMs + offsetMs);
    }
    return formatShortDuration(offsetMs);
  };

  const computePreviewFromClientX = (clientX: number): ScrubPreview | null => {
    const track = trackRef.current;
    if (!track || axisDurationMs <= 0) {
      return null;
    }
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) {
      return null;
    }
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const axisTargetMs = ratio * axisDurationMs;
    const realOffsetMs = compressIdle
      ? Math.round(scrubberToRealMs(axisTargetMs, activeTimeline.segments, activeTimeline.totalActiveMs))
      : Math.round(axisTargetMs);

    return {
      ratio,
      offsetMs: realOffsetMs,
    };
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const preview = computePreviewFromClientX(event.clientX);
    if (preview) {
      setScrubPreview(preview);
      onSeek(preview.offsetMs);
    }
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const preview = computePreviewFromClientX(event.clientX);
    if (!preview) {
      return;
    }
    setScrubPreview(preview);
    if (draggingRef.current) {
      onSeek(preview.offsetMs);
    }
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };

  const handlePointerLeave = () => {
    if (!draggingRef.current) {
      setScrubPreview(null);
    }
  };

  const tooltipPercent = scrubPreview
    ? Math.min(TOOLTIP_EDGE_MAX_PCT, Math.max(TOOLTIP_EDGE_MIN_PCT, scrubPreview.ratio * 100))
    : 0;

  return (
    <div className="replay-controller" aria-label="Replay playback controls">
      <div className="replay-scrubber-row">
        <span className="replay-time">{formatPositionLabel(clampedOffset)}</span>

        <div
          ref={trackRef}
          className="replay-scrubber-track"
          role="slider"
          aria-label="Replay timeline"
          aria-valuemin={0}
          aria-valuemax={Math.floor(axisDurationMs)}
          aria-valuenow={Math.floor(axisOffsetMs)}
          aria-valuetext={`${formatPositionLabel(clampedOffset)} of ${formatPositionLabel(endLabelOffsetMs)}`}
          tabIndex={0}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerLeave}
        >
          {scrubPreview ? (
            <>
              <div
                className="replay-hover-fill"
                style={{ width: `${scrubPreview.ratio * 100}%` }}
                aria-hidden="true"
              />
              <div
                className="replay-scrub-tooltip"
                style={{ left: `${tooltipPercent}%` }}
                role="tooltip"
              >
                {formatPositionLabel(scrubPreview.offsetMs)}
              </div>
            </>
          ) : null}

          {!compressIdle && safeDuration > 0
            ? inactivePeriods.map((period) => {
                const leftPct = (period.startMs / safeDuration) * 100;
                const widthPct = ((period.endMs - period.startMs) / safeDuration) * 100;
                return (
                  <div
                    key={`${period.startMs}-${period.endMs}`}
                    className="replay-idle-segment"
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    title={`Idle gap (${formatShortDuration(period.endMs - period.startMs)})`}
                  />
                );
              })
            : null}

          <div className="replay-progress-fill" style={{ width: `${progressPercent}%` }} />

          {compressIdle
            ? activeTimeline.segments.slice(1).map((segment, index) => {
                const previous = activeTimeline.segments[index];
                const omittedMs = segment.startMs - previous.endMs;
                const leftPct = (segment.compressedStartMs / activeTimeline.totalActiveMs) * 100;
                return (
                  <div
                    key={`seam-${segment.startMs}`}
                    className="replay-skip-seam"
                    style={{ left: `${leftPct}%` }}
                    title={`Omitted ${formatShortDuration(omittedMs)} idle`}
                  />
                );
              })
            : null}

          {axisDurationMs > 0
            ? timelineEntries.map((entry) => {
                const leftPct = toScrubberPercent(entry.offsetMs);
                const markerClass = resolveMarkerClass(entry);
                return (
                  <div
                    key={entry.id}
                    className={`replay-marker ${markerClass}`}
                    style={{ left: `${leftPct}%` }}
                    title={entry.summary}
                  />
                );
              })
            : null}

          <div className="replay-scrubber-thumb" style={{ left: `${progressPercent}%` }} />
        </div>

        <span
          className="replay-time"
          title={
            endLabelOffsetMs < safeDuration
              ? `Active end (full session ends at ${formatPositionLabel(safeDuration)})`
              : undefined
          }
        >
          {formatPositionLabel(endLabelOffsetMs)}
        </span>
      </div>

      <div className="replay-controls-row">
        <div className="replay-controls-left">
          <button
            type="button"
            className="ctrl-icon-btn"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause replay' : 'Play replay'}
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <PauseIcon /> : <PlayIcon />}
          </button>

          <div className="speed-group" role="group" aria-label="Playback speed">
            {PLAYBACK_SPEED_OPTIONS.map((option) => {
              const isSelected = speed === option;
              return (
                <button
                  key={option}
                  type="button"
                  className={`speed-btn ${isSelected ? 'is-active' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => onSpeedChange(option)}
                >
                  {option}x
                </button>
              );
            })}
          </div>

          <label className="skip-toggle">
            <input
              type="checkbox"
              checked={skipInactive}
              onChange={onToggleSkipInactive}
            />
            <span className="skip-toggle-track" aria-hidden="true">
              <span className="skip-toggle-knob" />
            </span>
            <span className="skip-toggle-label">skip inactive</span>
          </label>

          {skipNotice ? <span className="skip-notice">{skipNotice}</span> : null}
        </div>

        <div className="replay-controls-right">
          <button
            type="button"
            className="ctrl-icon-btn"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <ExitFullscreenIcon /> : <FullscreenIcon />}
          </button>
        </div>
      </div>
    </div>
  );
}

function resolveMarkerClass(entry: TimelineEntry): string {
  if (entry.isError) {
    return 'is-error';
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

function PlayIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path fill="currentColor" d="M4 2.5v11l9-5.5L4 2.5z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path fill="currentColor" d="M4 2.5h3v11H4zm5 0h3v11H9z" />
    </svg>
  );
}

function FullscreenIcon() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <path
        fill="currentColor"
        d="M2 2h4v1.5H3.5V6H2V2zm8 0h4v4h-1.5V3.5H10V2zM2 10h1.5v2.5H6V14H2v-4zm10.5 2.5V10H14v4h-4v-1.5h2.5z"
      />
    </svg>
  );
}

function ExitFullscreenIcon() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <path
        fill="currentColor"
        d="M5.5 2H4v2H2v1.5h3.5V2zm5 0v3.5H14V4h-2V2h-1.5zM2 10.5V12h2v2h1.5v-3.5H2zm8.5 0V14H12v-2h2v-1.5h-3.5z"
      />
    </svg>
  );
}
