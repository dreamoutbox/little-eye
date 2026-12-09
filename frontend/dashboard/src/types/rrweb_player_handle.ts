/**
 * Imperative handle exposed by `RrwebPlayerWidget` for seeking playback from parent components.
 */
export interface RrwebPlayerHandle {
  /**
   * Jumps the `rrweb-player` playhead to the given offset from session start.
   *
   * @param offsetMs - Target playback offset in milliseconds.
   */
  seekToMs: (offsetMs: number) => void;
}
