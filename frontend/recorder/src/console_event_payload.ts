import type { ConsoleLevel } from './enums/console_level';

/**
 * Payload emitted inside rrweb custom events tagged with `CustomEventTag.Console`.
 */
export interface ConsoleEventPayload {
  /** Console method severity level. */
  level: ConsoleLevel;
  /** Safely serialized console arguments. */
  args: unknown[];
  /** Client Unix epoch timestamp in milliseconds when the console call occurred. */
  timestamp: number;
}
