import {
  INACTIVE_PERIOD_THRESHOLD_MS,
  RRWEB_CUSTOM_EVENT_TYPE,
  RRWEB_INCREMENTAL_SNAPSHOT_TYPE,
  RRWEB_SOURCE_DRAG,
  RRWEB_SOURCE_INPUT,
  RRWEB_SOURCE_MEDIA_INTERACTION,
  RRWEB_SOURCE_MOUSE_INTERACTION,
  RRWEB_SOURCE_MOUSE_MOVE,
  RRWEB_SOURCE_SCROLL,
  RRWEB_SOURCE_TOUCH_MOVE,
  RRWEB_SOURCE_VIEWPORT_RESIZE,
  SKIP_POST_BUFFER_MS,
  SKIP_PRE_ROLL_MS,
} from './constants';
import type { InactivePeriod } from './types/inactive_period';

const ACTIVE_INCREMENTAL_SOURCES = new Set([
  RRWEB_SOURCE_MOUSE_MOVE,
  RRWEB_SOURCE_MOUSE_INTERACTION,
  RRWEB_SOURCE_SCROLL,
  RRWEB_SOURCE_VIEWPORT_RESIZE,
  RRWEB_SOURCE_INPUT,
  RRWEB_SOURCE_TOUCH_MOVE,
  RRWEB_SOURCE_MEDIA_INTERACTION,
  RRWEB_SOURCE_DRAG,
]);

/**
 * Contiguous non-idle interval mapped onto a compressed scrubber axis when `skip inactive` is on.
 */
export interface ActiveSegment {
  /** Real replay start offset in milliseconds. */
  startMs: number;
  /** Real replay end offset in milliseconds. */
  endMs: number;
  /** Start position on the compressed active-only axis in milliseconds. */
  compressedStartMs: number;
  /** End position on the compressed active-only axis in milliseconds. */
  compressedEndMs: number;
}

/**
 * Target offset chosen when jumping over an inactive period during replay.
 */
export interface SkipJumpTarget {
  /** Playback offset (ms) to seek to immediately. */
  targetMs: number;
  /** Length of the skipped idle interval (ms) for status feedback. */
  skippedMs: number;
  /** `true` when the idle period ran until the end of the session. */
  reachedEnd: boolean;
}

/**
 * Scans raw `rrweb` events and returns contiguous idle gaps longer than `thresholdMs`
 * where no user interactions or custom console/network events occurred.
 *
 * @param events - Chronological `rrweb` event array.
 * @param thresholdMs - Minimum idle duration (ms) required to treat a gap as inactive.
 * @returns Ordered list of inactive intervals relative to the first event timestamp.
 * @example
 * ```ts
 * const periods = findInactivePeriods(sessionEvents, 4000);
 * ```
 */
export function findInactivePeriods(
  events: unknown[],
  thresholdMs = INACTIVE_PERIOD_THRESHOLD_MS,
): InactivePeriod[] {
  if (!Array.isArray(events) || events.length < 2) {
    return [];
  }

  const timestamps = extractEventBounds(events);
  if (timestamps === null) {
    return [];
  }

  const { startTimestamp, endTimestamp } = timestamps;
  const periods: InactivePeriod[] = [];
  let lastActiveOffsetMs = 0;

  for (const rawEvent of events) {
    if (!isRecord(rawEvent) || typeof rawEvent.timestamp !== 'number') {
      continue;
    }
    if (!isMeaningfulActivityEvent(rawEvent)) {
      continue;
    }

    const offsetMs = Math.max(0, rawEvent.timestamp - startTimestamp);
    if (offsetMs - lastActiveOffsetMs > thresholdMs) {
      periods.push({ startMs: lastActiveOffsetMs, endMs: offsetMs });
    }
    lastActiveOffsetMs = Math.max(lastActiveOffsetMs, offsetMs);
  }

  const totalDurationMs = Math.max(0, endTimestamp - startTimestamp);
  if (totalDurationMs - lastActiveOffsetMs > thresholdMs) {
    periods.push({ startMs: lastActiveOffsetMs, endMs: totalDurationMs });
  }

  return periods;
}

/**
 * Determines whether the current playhead sits inside an inactive interval and should
 * jump straight to the next active event (or session end for trailing idleness).
 *
 * @param currentOffsetMs - Current replay playhead offset in milliseconds.
 * @param totalDurationMs - Total session duration in milliseconds.
 * @param inactivePeriods - Precomputed inactive periods from `findInactivePeriods`.
 * @returns Jump target details, or `null` when playback should continue normally.
 * @example
 * ```ts
 * const jump = findSkipTargetMs(offsetMs, totalMs, inactivePeriods);
 * if (jump) seekAndContinue(jump.targetMs, jump.reachedEnd);
 * ```
 */
export function findSkipTargetMs(
  currentOffsetMs: number,
  totalDurationMs: number,
  inactivePeriods: ReadonlyArray<InactivePeriod>,
): SkipJumpTarget | null {
  for (const period of inactivePeriods) {
    const isTrailingIdle = period.endMs >= totalDurationMs;
    const triggerStartMs = period.startMs + SKIP_POST_BUFFER_MS;
    const landMs = isTrailingIdle
      ? totalDurationMs
      : Math.max(period.startMs, period.endMs - SKIP_PRE_ROLL_MS);

    if (currentOffsetMs >= triggerStartMs && currentOffsetMs < landMs) {
      return {
        targetMs: landMs,
        skippedMs: Math.max(0, landMs - currentOffsetMs),
        reachedEnd: isTrailingIdle,
      };
    }
  }
  return null;
}

/**
 * Builds ordered active (non-idle) segments for mapping replay offsets onto a compressed
 * scrubber bar that omits inactive gaps.
 *
 * @param totalDurationMs - Total session duration in milliseconds.
 * @param inactivePeriods - Precomputed ordered idle intervals from `findInactivePeriods`.
 * @returns Active segments with real and compressed offsets, plus total active duration.
 * @example
 * ```ts
 * const { segments, totalActiveMs } = buildActiveTimeline(60_000, [{ startMs: 10_000, endMs: 50_000 }]);
 * // segments cover [0, 10_000] and [50_000, 60_000]; totalActiveMs === 20_000
 * ```
 */
export function buildActiveTimeline(
  totalDurationMs: number,
  inactivePeriods: ReadonlyArray<InactivePeriod>,
): { segments: ActiveSegment[]; totalActiveMs: number } {
  const safeTotal = Math.max(0, totalDurationMs);
  if (safeTotal === 0) {
    return { segments: [], totalActiveMs: 0 };
  }

  const segments: ActiveSegment[] = [];
  let cursorMs = 0;
  let compressedCursorMs = 0;

  for (const period of inactivePeriods) {
    const gapStart = Math.min(safeTotal, Math.max(cursorMs, period.startMs));
    const gapEnd = Math.min(safeTotal, Math.max(gapStart, period.endMs));

    if (gapStart > cursorMs) {
      const length = gapStart - cursorMs;
      segments.push({
        startMs: cursorMs,
        endMs: gapStart,
        compressedStartMs: compressedCursorMs,
        compressedEndMs: compressedCursorMs + length,
      });
      compressedCursorMs += length;
    }

    cursorMs = gapEnd;
  }

  if (cursorMs < safeTotal) {
    const length = safeTotal - cursorMs;
    segments.push({
      startMs: cursorMs,
      endMs: safeTotal,
      compressedStartMs: compressedCursorMs,
      compressedEndMs: compressedCursorMs + length,
    });
    compressedCursorMs += length;
  }

  if (segments.length === 0) {
    return {
      segments: [
        {
          startMs: 0,
          endMs: safeTotal,
          compressedStartMs: 0,
          compressedEndMs: safeTotal,
        },
      ],
      totalActiveMs: safeTotal,
    };
  }

  return { segments, totalActiveMs: compressedCursorMs };
}

/**
 * Projects a real replay offset (ms) onto the compressed active-only scrubber axis (ms).
 * Offsets inside an omitted idle gap snap cleanly to the nearest seam boundary.
 *
 * @param realOffsetMs - Actual playback offset in milliseconds.
 * @param segments - Active segments produced by `buildActiveTimeline`.
 * @param totalActiveMs - Total compressed duration in milliseconds.
 * @returns Offset on the compressed scrubber axis in milliseconds.
 */
export function realToScrubberMs(
  realOffsetMs: number,
  segments: ReadonlyArray<ActiveSegment>,
  totalActiveMs: number,
): number {
  if (segments.length === 0 || totalActiveMs <= 0) {
    return 0;
  }
  const clamped = Math.max(0, realOffsetMs);

  for (const segment of segments) {
    if (clamped < segment.startMs) {
      return segment.compressedStartMs;
    }
    if (clamped <= segment.endMs) {
      return segment.compressedStartMs + (clamped - segment.startMs);
    }
  }
  return totalActiveMs;
}

/**
 * Converts a compressed active-only scrubber offset (ms) back to a real replay offset (ms).
 *
 * @param scrubberMs - Position on the compressed scrubber axis in milliseconds.
 * @param segments - Active segments produced by `buildActiveTimeline`.
 * @param totalActiveMs - Total compressed duration in milliseconds.
 * @returns Real playback offset in milliseconds.
 */
export function scrubberToRealMs(
  scrubberMs: number,
  segments: ReadonlyArray<ActiveSegment>,
  totalActiveMs: number,
): number {
  if (segments.length === 0 || totalActiveMs <= 0) {
    return 0;
  }
  const clamped = Math.min(totalActiveMs, Math.max(0, scrubberMs));

  for (const segment of segments) {
    if (clamped <= segment.compressedEndMs) {
      return segment.startMs + (clamped - segment.compressedStartMs);
    }
  }
  return segments[segments.length - 1].endMs;
}

function isMeaningfulActivityEvent(event: Record<string, unknown>): boolean {
  if (event.type === RRWEB_CUSTOM_EVENT_TYPE) {
    return true;
  }
  if (event.type !== RRWEB_INCREMENTAL_SNAPSHOT_TYPE || !isRecord(event.data)) {
    return false;
  }
  return typeof event.data.source === 'number' && ACTIVE_INCREMENTAL_SOURCES.has(event.data.source);
}

function extractEventBounds(
  events: unknown[],
): { startTimestamp: number; endTimestamp: number } | null {
  let startTimestamp: number | null = null;
  let endTimestamp: number | null = null;

  for (const rawEvent of events) {
    if (!isRecord(rawEvent) || typeof rawEvent.timestamp !== 'number') {
      continue;
    }
    if (startTimestamp === null || rawEvent.timestamp < startTimestamp) {
      startTimestamp = rawEvent.timestamp;
    }
    if (endTimestamp === null || rawEvent.timestamp > endTimestamp) {
      endTimestamp = rawEvent.timestamp;
    }
  }

  if (startTimestamp === null || endTimestamp === null) {
    return null;
  }
  return { startTimestamp, endTimestamp };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
