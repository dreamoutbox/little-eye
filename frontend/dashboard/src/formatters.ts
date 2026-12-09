import { MILLISECONDS_PER_DAY, TRUNCATED_ANON_ID_LENGTH } from './constants';

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const TIME_PAD_LENGTH = 2;
const MS_PAD_LENGTH = 3;

/**
 * Formats a Unix epoch millisecond timestamp as a concise UTC-neutral local date/time string.
 *
 * @param epochMs - Timestamp in Unix epoch milliseconds.
 * @returns Formatted date/time string (e.g. `2026-12-09 01:50:21`).
 */
export function formatTimestamp(epochMs: number): string {
  if (!Number.isFinite(epochMs)) {
    return '-';
  }
  const date = new Date(epochMs);
  const year = date.getFullYear();
  const month = padTwo(date.getMonth() + 1);
  const day = padTwo(date.getDate());
  const hours = padTwo(date.getHours());
  const minutes = padTwo(date.getMinutes());
  const seconds = padTwo(date.getSeconds());
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

/**
 * Formats a session duration between start and end timestamps.
 *
 * @param startedAtMs - Session start timestamp in milliseconds.
 * @param endedAtMs - Session end timestamp in milliseconds.
 * @returns Human-readable duration string (e.g. `12.4s`, `2m 05s`).
 */
export function formatDurationMs(startedAtMs: number, endedAtMs: number): string {
  const durationMs = Math.max(0, endedAtMs - startedAtMs);
  const totalSeconds = durationMs / MS_PER_SECOND;

  if (totalSeconds < SECONDS_PER_MINUTE) {
    return `${totalSeconds.toFixed(1)}s`;
  }

  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const remainingSeconds = Math.floor(totalSeconds % SECONDS_PER_MINUTE);
  return `${minutes}m ${padTwo(remainingSeconds)}s`;
}

/**
 * Formats a replay playback offset in milliseconds as `+MM:SS.mmm`.
 *
 * @param offsetMs - Offset from session start in milliseconds.
 * @returns Formatted offset label.
 */
export function formatOffsetMs(offsetMs: number): string {
  const clamped = Math.max(0, Math.floor(offsetMs));
  const totalSeconds = Math.floor(clamped / MS_PER_SECOND);
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  const millis = clamped % MS_PER_SECOND;
  return `+${padTwo(minutes)}:${padTwo(seconds)}.${String(millis).padStart(MS_PAD_LENGTH, '0')}`;
}

/**
 * Truncates an anonymous browser identifier to `TRUNCATED_ANON_ID_LENGTH` characters with ellipsis.
 *
 * @param anonId - Full anonymous identifier string.
 * @returns Truncated identifier suitable for compact table cells.
 */
export function truncateAnonId(anonId: string): string {
  if (anonId.length <= TRUNCATED_ANON_ID_LENGTH) {
    return anonId;
  }
  return `${anonId.slice(0, TRUNCATED_ANON_ID_LENGTH)}...`;
}

/**
 * Converts an HTML `<input type="date">` value (`YYYY-MM-DD`) to inclusive UTC start-of-day epoch ms.
 *
 * @param dateValue - Date string formatted as `YYYY-MM-DD`.
 * @returns UTC midnight timestamp in milliseconds, or `undefined` if empty/invalid.
 */
export function dateInputToUtcStartMs(dateValue: string): number | undefined {
  if (!dateValue) {
    return undefined;
  }
  const parsed = Date.parse(`${dateValue}T00:00:00.000Z`);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * Converts an HTML `<input type="date">` value (`YYYY-MM-DD`) to inclusive UTC end-of-day epoch ms.
 *
 * @param dateValue - Date string formatted as `YYYY-MM-DD`.
 * @returns UTC end-of-day timestamp in milliseconds (`23:59:59.999Z`), or `undefined` if empty/invalid.
 */
export function dateInputToUtcEndMs(dateValue: string): number | undefined {
  const startMs = dateInputToUtcStartMs(dateValue);
  if (startMs === undefined) {
    return undefined;
  }
  return startMs + MILLISECONDS_PER_DAY - 1;
}

function padTwo(value: number): string {
  return String(value).padStart(TIME_PAD_LENGTH, '0');
}
