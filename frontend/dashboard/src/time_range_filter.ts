import type { ParsedTimeBound } from './types/parsed_time_bound';

const TIME_PATTERN = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/;
const MAX_HOUR = 23;
const MAX_MINUTE_OR_SECOND = 59;
const MS_PER_SECOND = 1_000;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;

/**
 * Parses a wall-clock time-of-day string (`HH:MM`, `HH:MM:SS`, or `HH:MM:SS.mmm`)
 * into milliseconds since local midnight.
 *
 * @param rawInput - User-entered time filter string.
 * @returns Parsed milliseconds and validity flag. Empty input yields `{ msOfDay: null, isValid: true }`.
 * @example
 * ```ts
 * parseTimeOfDayMs('09:20:00'); // { msOfDay: 33600000, isValid: true }
 * ```
 */
export function parseTimeOfDayMs(rawInput: string): ParsedTimeBound {
  const trimmed = rawInput.trim();
  if (trimmed.length === 0) {
    return { msOfDay: null, isValid: true };
  }

  const match = TIME_PATTERN.exec(trimmed);
  if (!match) {
    return { msOfDay: null, isValid: false };
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = match[3] !== undefined ? Number(match[3]) : 0;
  const millisRaw = match[4] ?? '';
  const millis = millisRaw.length > 0 ? Number(millisRaw.padEnd(3, '0')) : 0;

  if (hours > MAX_HOUR || minutes > MAX_MINUTE_OR_SECOND || seconds > MAX_MINUTE_OR_SECOND) {
    return { msOfDay: null, isValid: false };
  }

  const msOfDay = hours * MS_PER_HOUR + minutes * MS_PER_MINUTE + seconds * MS_PER_SECOND + millis;
  return { msOfDay, isValid: true };
}

/**
 * Checks whether an epoch timestamp falls within optional local wall-clock time-of-day bounds.
 * Supports open-ended bounds (`null`) and overnight wrap when `startMsOfDay > endMsOfDay`.
 *
 * @param epochMs - Event timestamp in Unix epoch milliseconds.
 * @param startMsOfDay - Inclusive start bound in milliseconds since local midnight, or `null`.
 * @param endMsOfDay - Inclusive end bound in milliseconds since local midnight, or `null`.
 * @returns `true` if the timestamp satisfies the active range bounds.
 * @example
 * ```ts
 * matchesTimeRange(event.timestamp, 9 * 3600_000, 9 * 3600_000 + 20 * 60_000);
 * ```
 */
export function matchesTimeRange(
  epochMs: number,
  startMsOfDay: number | null,
  endMsOfDay: number | null,
): boolean {
  if (startMsOfDay === null && endMsOfDay === null) {
    return true;
  }

  const date = new Date(epochMs);
  const currentMsOfDay =
    date.getHours() * MS_PER_HOUR +
    date.getMinutes() * MS_PER_MINUTE +
    date.getSeconds() * MS_PER_SECOND +
    date.getMilliseconds();

  if (startMsOfDay !== null && endMsOfDay !== null) {
    if (startMsOfDay <= endMsOfDay) {
      return currentMsOfDay >= startMsOfDay && currentMsOfDay <= endMsOfDay;
    }
    return currentMsOfDay >= startMsOfDay || currentMsOfDay <= endMsOfDay;
  }

  if (startMsOfDay !== null) {
    return currentMsOfDay >= startMsOfDay;
  }
  return endMsOfDay === null || currentMsOfDay <= endMsOfDay;
}
