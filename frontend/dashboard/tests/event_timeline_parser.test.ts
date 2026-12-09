import { describe, expect, it } from 'vitest';
import { TimelineEntryKind } from '../src/enums/timeline_entry_kind';
import { parseTimelineEntries } from '../src/event_timeline_parser';

describe('parseTimelineEntries', () => {
  it('returns empty array when events list is empty', () => {
    expect(parseTimelineEntries([])).toEqual([]);
  });

  it('extracts console and network custom events with playback offsets and error flags', () => {
    const baseTimestamp = 1_700_000_000_000;
    const events = [
      {
        type: 2,
        timestamp: baseTimestamp,
        data: { node: {} },
      },
      {
        type: 3,
        timestamp: baseTimestamp + 100,
        data: { source: 2 },
      },
      {
        type: 5,
        timestamp: baseTimestamp + 250,
        data: {
          tag: 'console',
          payload: {
            level: 'info',
            args: ['App mounted'],
          },
        },
      },
      {
        type: 5,
        timestamp: baseTimestamp + 750,
        data: {
          tag: 'console',
          payload: {
            level: 'error',
            args: ['Unhandled failure', { code: 500 }],
          },
        },
      },
      {
        type: 5,
        timestamp: baseTimestamp + 1_200,
        data: {
          tag: 'network',
          payload: {
            transport: 'fetch',
            method: 'GET',
            url: '/api/todos',
            status: 200,
            ok: true,
            durationMs: 42,
            error: null,
          },
        },
      },
      {
        type: 5,
        timestamp: baseTimestamp + 1_850,
        data: {
          tag: 'network',
          payload: {
            transport: 'fetch',
            method: 'POST',
            url: '/api/todos',
            status: 500,
            ok: false,
            durationMs: 88,
            error: 'Internal Server Error',
          },
        },
      },
      {
        type: 5,
        timestamp: baseTimestamp - 50,
        data: {
          tag: 'network',
          payload: {
            transport: 'xhr',
            method: 'GET',
            url: '/api/status-only-error',
            status: 404,
            durationMs: 12,
            error: null,
          },
        },
      },
      {
        type: 5,
        timestamp: baseTimestamp + 2_000,
        data: {
          tag: 'unrelated-tag',
          payload: {},
        },
      },
    ];

    const entries = parseTimelineEntries(events);
    expect(entries).toHaveLength(5);

    expect(entries[0]).toMatchObject({
      kind: TimelineEntryKind.Console,
      offsetMs: 250,
      isError: false,
      level: 'info',
    });
    expect(entries[0].summary).toContain('[info] App mounted');

    expect(entries[1]).toMatchObject({
      kind: TimelineEntryKind.Console,
      offsetMs: 750,
      isError: true,
      level: 'error',
    });
    expect(entries[1].summary).toContain('Unhandled failure');

    expect(entries[2]).toMatchObject({
      kind: TimelineEntryKind.Network,
      offsetMs: 1_200,
      isError: false,
      method: 'GET',
      status: 200,
      ok: true,
    });

    expect(entries[3]).toMatchObject({
      kind: TimelineEntryKind.Network,
      offsetMs: 1_850,
      isError: true,
      method: 'POST',
      status: 500,
      ok: false,
    });

    expect(entries[4]).toMatchObject({
      kind: TimelineEntryKind.Network,
      offsetMs: 0,
      isError: true,
      status: 404,
    });
  });
});
