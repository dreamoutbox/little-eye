import type { LifecycleEventType } from './enums/lifecycle_event_type';

/**
 * Payload carried by `CustomEventTag.Lifecycle` custom events emitted by `TraceRecorder`.
 */
export interface LifecycleEventPayload {
  /** Canonical lifecycle event kind. */
  type: LifecycleEventType;
  /** Current document URL when the lifecycle event occurred, or `null` outside a browser. */
  url: string | null;
  /** Client Unix epoch timestamp in milliseconds when the event was observed. */
  timestamp: number;
}
