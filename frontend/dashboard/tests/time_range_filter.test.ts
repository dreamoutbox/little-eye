import { describe, expect, it } from 'vitest';
import { matchesTimeRange, parseTimeOfDayMs } from '../src/time_range_filter';

describe('parseTimeOfDayMs', () => {
  it('treats empty input as valid open bound', () => {
    expect(parseTimeOfDayMs('')).toEqual({ msOfDay: null, isValid: true });
    expect(parseTimeOfDayMs('   ')).toEqual({ msOfDay: null, isValid: true });
  });

  it('parses HH:MM, HH:MM:SS, and HH:MM:SS.mmm formats', () => {
    expect(parseTimeOfDayMs('09:00')).toEqual({
      msOfDay: 9 * 3_600_000,
      isValid: true,
    });
    expect(parseTimeOfDayMs('09:20:15')).toEqual({
      msOfDay: 9 * 3_600_000 + 20 * 60_000 + 15_000,
      isValid: true,
    });
    expect(parseTimeOfDayMs('09:20:15.25')).toEqual({
      msOfDay: 9 * 3_600_000 + 20 * 60_000 + 15_250,
      isValid: true,
    });
  });

  it('rejects out-of-range and malformed time strings', () => {
    expect(parseTimeOfDayMs('24:00:00')).toEqual({ msOfDay: null, isValid: false });
    expect(parseTimeOfDayMs('09:60:00')).toEqual({ msOfDay: null, isValid: false });
    expect(parseTimeOfDayMs('abc')).toEqual({ msOfDay: null, isValid: false });
  });
});

describe('matchesTimeRange', () => {
  const localEpoch = (hours: number, minutes: number, seconds = 0): number =>
    new Date(2026, 11, 27, hours, minutes, seconds, 0).getTime();

  it('filters inclusive local wall-clock ranges like 09:00:00 - 09:20:00', () => {
    const start = parseTimeOfDayMs('09:00:00').msOfDay;
    const end = parseTimeOfDayMs('09:20:00').msOfDay;

    expect(matchesTimeRange(localEpoch(8, 59, 59), start, end)).toBe(false);
    expect(matchesTimeRange(localEpoch(9, 0, 0), start, end)).toBe(true);
    expect(matchesTimeRange(localEpoch(9, 10, 30), start, end)).toBe(true);
    expect(matchesTimeRange(localEpoch(9, 20, 0), start, end)).toBe(true);
    expect(matchesTimeRange(localEpoch(9, 20, 1), start, end)).toBe(false);
  });

  it('supports open-ended ranges', () => {
    const start = parseTimeOfDayMs('09:15:00').msOfDay;
    const end = parseTimeOfDayMs('09:05:00').msOfDay;

    expect(matchesTimeRange(localEpoch(9, 14, 59), start, null)).toBe(false);
    expect(matchesTimeRange(localEpoch(9, 15, 0), start, null)).toBe(true);
    expect(matchesTimeRange(localEpoch(9, 5, 0), null, end)).toBe(true);
    expect(matchesTimeRange(localEpoch(9, 5, 1), null, end)).toBe(false);
  });
});
