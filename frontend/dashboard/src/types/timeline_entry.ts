import type { InteractionAction } from '../enums/interaction_action';
import type { LifecycleEventType } from '../enums/lifecycle_event_type';
import type { TimelineEntryKind } from '../enums/timeline_entry_kind';

/**
 * Normalized console, network, user interaction, or page lifecycle event extracted from an `rrweb` stream.
 */
export interface TimelineEntry {
  /** Stable deterministic key for React list rendering. */
  id: string;
  /** Entry category (`console`, `network`, `interaction`, or `lifecycle`). */
  kind: TimelineEntryKind;
  /** Original event timestamp in Unix epoch milliseconds. */
  timestamp: number;
  /** Offset from the session's first event timestamp in milliseconds (`>= 0`). */
  offsetMs: number;
  /** End offset in milliseconds for coalesced entries such as consecutive typing. */
  endOffsetMs?: number;
  /** Whether the entry represents an error condition. */
  isError: boolean;
  /** Concise human-readable summary for list display. */
  summary: string;
  /** Console severity level when `kind === TimelineEntryKind.Console`. */
  level?: string;
  /** Serialized console arguments when `kind === TimelineEntryKind.Console`. */
  args?: unknown[];
  /** Network transport (`fetch` or `xhr`) when `kind === TimelineEntryKind.Network`. */
  transport?: string;
  /** HTTP method when `kind === TimelineEntryKind.Network`. */
  method?: string;
  /** Request URL when `kind === TimelineEntryKind.Network`. */
  url?: string;
  /** HTTP status code or `null` when the request failed before receiving a response. */
  status?: number | null;
  /** Whether the network call succeeded (`true`) or failed (`false`). */
  ok?: boolean;
  /** Request duration in milliseconds when `kind === TimelineEntryKind.Network`. */
  durationMs?: number;
  /** Error message when a network call failed, otherwise `null`. */
  error?: string | null;
  /** Interaction action when `kind === TimelineEntryKind.Interaction`. */
  interactionAction?: InteractionAction;
  /** Readable target element descriptor (e.g. `button "Add Todo"`). */
  targetLabel?: string;
  /** Final entered value for text inputs (masked for password inputs). */
  inputValue?: string;
  /** Original `rrweb` node id of the interacted element. */
  targetNodeId?: number;
  /** Page lifecycle variant when `kind === TimelineEntryKind.Lifecycle`. */
  lifecycleType?: LifecycleEventType;
}
