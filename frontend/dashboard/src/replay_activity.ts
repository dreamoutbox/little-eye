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
