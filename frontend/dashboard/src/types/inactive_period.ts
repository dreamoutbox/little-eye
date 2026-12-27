/**
 * Contiguous idle interval in a replay timeline expressed as offsets from session start.
 */
export interface InactivePeriod {
  /** Start offset of the inactive gap in milliseconds (`>= 0`). */
  startMs: number;
  /** End offset of the inactive gap in milliseconds (`> startMs`). */
  endMs: number;
}
