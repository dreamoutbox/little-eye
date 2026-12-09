import { EventType, IncrementalSource, type eventWithTime } from 'rrweb';
import { describe, expect, it } from 'vitest';
import { CustomEventTag } from '../src/enums/custom_event_tag';
import { TraceEventKind } from '../src/enums/trace_event_kind';
import { classifyRrwebEvent } from '../src/event_classifier';

describe('classifyRrwebEvent', () => {
  it('classifies FullSnapshot as snapshot', () => {
    const event = {
      type: EventType.FullSnapshot,
      data: { node: { type: 0, id: 1, childNodes: [] }, initialOffset: { top: 0, left: 0 } },
      timestamp: 1_700_000_000_000,
    } as unknown as eventWithTime;

    const wire = classifyRrwebEvent(event, 1);
    expect(wire.kind).toBe(TraceEventKind.Snapshot);
    expect(wire.seq).toBe(1);
    expect(wire.timestamp).toBe(1_700_000_000_000);
    expect(wire.event_id).toBeTruthy();
    expect(wire.raw).toBe(event);
  });

  it('classifies IncrementalSnapshot mutation sources as mutation', () => {
    const event = {
      type: EventType.IncrementalSnapshot,
      data: { source: IncrementalSource.Mutation, adds: [], removes: [], texts: [], attributes: [] },
      timestamp: 1_700_000_000_100,
    } as unknown as eventWithTime;

    const wire = classifyRrwebEvent(event, 2);
    expect(wire.kind).toBe(TraceEventKind.Mutation);
  });

  it('classifies IncrementalSnapshot interaction sources as input', () => {
    const inputSources = [
      IncrementalSource.MouseInteraction,
      IncrementalSource.Input,
      IncrementalSource.Scroll,
      IncrementalSource.Selection,
      IncrementalSource.ViewportResize,
      IncrementalSource.MouseMove,
    ];

    for (const source of inputSources) {
      const event = {
        type: EventType.IncrementalSnapshot,
        data: { source },
        timestamp: 1_700_000_000_200,
      } as unknown as eventWithTime;

      expect(classifyRrwebEvent(event, 3).kind).toBe(TraceEventKind.Input);
    }
  });

  it('classifies Custom console and network events', () => {
    const consoleEvent = {
      type: EventType.Custom,
      data: { tag: CustomEventTag.Console, payload: { level: 'error', args: ['boom'] } },
      timestamp: 1_700_000_000_300,
    } as unknown as eventWithTime;

    const networkEvent = {
      type: EventType.Custom,
      data: { tag: CustomEventTag.Network, payload: { method: 'GET', status: 500, ok: false } },
      timestamp: 1_700_000_000_400,
    } as unknown as eventWithTime;

    expect(classifyRrwebEvent(consoleEvent, 4).kind).toBe(TraceEventKind.Console);
    expect(classifyRrwebEvent(networkEvent, 5).kind).toBe(TraceEventKind.Network);
  });

  it('classifies Meta, Load, DomContentLoaded, and Plugin events as lifecycle', () => {
    const lifecycleTypes = [
      EventType.DomContentLoaded,
      EventType.Load,
      EventType.Meta,
      EventType.Plugin,
    ];

    for (const type of lifecycleTypes) {
      const event = {
        type,
        data: {},
        timestamp: 1_700_000_000_500,
      } as unknown as eventWithTime;

      expect(classifyRrwebEvent(event, 6).kind).toBe(TraceEventKind.Lifecycle);
    }
  });
});
