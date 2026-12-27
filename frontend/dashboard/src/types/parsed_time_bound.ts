/**
 * Result of parsing a user-entered time-of-day bound (`HH:MM`, `HH:MM:SS`, or `HH:MM:SS.mmm`).
 */
export interface ParsedTimeBound {
  /** Milliseconds elapsed since local midnight (`0 .. 86_399_999`), or `null` when empty/invalid. */
  msOfDay: number | null;
  /** `true` when the raw string is empty or matches a valid time-of-day format. */
  isValid: boolean;
}
