import { EventType, IncrementalSource, type eventWithTime } from 'rrweb';
import { CustomEventTag } from './enums/custom_event_tag';
import { TraceEventKind } from './enums/trace_event_kind';
import { generateUuid } from './uuid';
import type { WireTraceEvent } from './wire_trace_event';

const INPUT_INCREMENTAL_SOURCES = new Set<IncrementalSource>([
  IncrementalSource.MouseMove,
  IncrementalSource.MouseInteraction,
  IncrementalSource.Scroll,
  IncrementalSource.ViewportResize,
  IncrementalSource.Input,
  IncrementalSource.TouchMove,
  IncrementalSource.MediaInteraction,
  IncrementalSource.Drag,
  IncrementalSource.Selection,
]);

/**
 * Maps a raw `rrweb` event into the backend `WireTraceEvent` envelope with its
 * canonical `TraceEventKind` discriminant.
 *
 * @param event - Raw event emitted by `rrweb.record()`.
 * @param seq - Monotonic per-session sequence number assigned by `IdentityStorage`.
 * @returns Classified `WireTraceEvent` ready for batching and transport.
 * @example
 * ```ts
 * const wireEvent = classifyRrwebEvent(rrwebEvent, 1);
 * ```
 */
export function classifyRrwebEvent(event: eventWithTime, seq: number): WireTraceEvent {
  return {
    kind: resolveEventKind(event),
    event_id: generateUuid(),
    timestamp: event.timestamp,
    seq,
    raw: event,
  };
}

function resolveEventKind(event: eventWithTime): TraceEventKind {
  switch (event.type) {
    case EventType.FullSnapshot:
      return TraceEventKind.Snapshot;
    case EventType.IncrementalSnapshot:
      return resolveIncrementalKind(event.data.source);
    case EventType.Custom:
      return resolveCustomKind(event.data.tag);
    case EventType.DomContentLoaded:
    case EventType.Load:
    case EventType.Meta:
    case EventType.Plugin:
    case EventType.Asset:
    case EventType.Annotation:
      return TraceEventKind.Lifecycle;
    default:
      return TraceEventKind.Lifecycle;
  }
}

function resolveIncrementalKind(source: IncrementalSource): TraceEventKind {
  if (INPUT_INCREMENTAL_SOURCES.has(source)) {
    return TraceEventKind.Input;
  }
  return TraceEventKind.Mutation;
}

function resolveCustomKind(tag: string): TraceEventKind {
  if (tag === CustomEventTag.Console) {
    return TraceEventKind.Console;
  }
  if (tag === CustomEventTag.Network) {
    return TraceEventKind.Network;
  }
  if (tag === CustomEventTag.Lifecycle) {
    return TraceEventKind.Lifecycle;
  }
  return TraceEventKind.Lifecycle;
}
