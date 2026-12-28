import { describe, expect, it } from 'vitest';
import { InteractionAction } from '../src/enums/interaction_action';
import { LifecycleEventType } from '../src/enums/lifecycle_event_type';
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
        data: { node: { id: 1, tagName: 'html', childNodes: [] } },
      },
      {
        type: 3,
        timestamp: baseTimestamp + 100,
        data: { source: 2, type: 2, id: 99 },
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
    expect(entries).toHaveLength(6);

    expect(entries[0]).toMatchObject({
      kind: TimelineEntryKind.Interaction,
      interactionAction: InteractionAction.Click,
      offsetMs: 100,
    });

    expect(entries[1]).toMatchObject({
      kind: TimelineEntryKind.Console,
      offsetMs: 250,
      isError: false,
      level: 'info',
    });
    expect(entries[1].summary).toContain('[info] App mounted');

    expect(entries[2]).toMatchObject({
      kind: TimelineEntryKind.Console,
      offsetMs: 750,
      isError: true,
      level: 'error',
    });
    expect(entries[2].summary).toContain('Unhandled failure');

    expect(entries[3]).toMatchObject({
      kind: TimelineEntryKind.Network,
      offsetMs: 1_200,
      isError: false,
      method: 'GET',
      status: 200,
      ok: true,
    });

    expect(entries[4]).toMatchObject({
      kind: TimelineEntryKind.Network,
      offsetMs: 1_850,
      isError: true,
      method: 'POST',
      status: 500,
      ok: false,
    });

    expect(entries[5]).toMatchObject({
      kind: TimelineEntryKind.Network,
      offsetMs: 0,
      isError: true,
      status: 404,
    });
  });

  it('extracts labeled button clicks, coalesced text typing, checkbox toggles, and masked passwords', () => {
    const baseTimestamp = 1_700_000_000_000;
    const events = [
      {
        type: 2,
        timestamp: baseTimestamp,
        data: {
          node: {
            id: 1,
            tagName: 'body',
            childNodes: [
              {
                id: 10,
                tagName: 'button',
                attributes: { type: 'button' },
                childNodes: [{ id: 11, tagName: 'span', textContent: 'Add Todo', childNodes: [] }],
              },
              {
                id: 20,
                tagName: 'input',
                attributes: { type: 'text', placeholder: 'Enter todo' },
                childNodes: [],
              },
              {
                id: 30,
                tagName: 'input',
                attributes: { type: 'checkbox' },
                childNodes: [],
              },
              {
                id: 40,
                tagName: 'input',
                attributes: { type: 'password', name: 'secret' },
                childNodes: [],
              },
            ],
          },
        },
      },
      // Click on nested span inside button should resolve to button "Add Todo".
      {
        type: 3,
        timestamp: baseTimestamp + 500,
        data: { source: 2, type: 2, id: 11 },
      },
      // Consecutive typing on same input should coalesce into a single entry.
      {
        type: 3,
        timestamp: baseTimestamp + 1_000,
        data: { source: 5, id: 20, text: '3', isChecked: false },
      },
      {
        type: 3,
        timestamp: baseTimestamp + 1_300,
        data: { source: 5, id: 20, text: '33', isChecked: false },
      },
      {
        type: 3,
        timestamp: baseTimestamp + 1_600,
        data: { source: 5, id: 20, text: '333', isChecked: false },
      },
      // Checkbox toggle should be recorded immediately.
      {
        type: 3,
        timestamp: baseTimestamp + 2_000,
        data: { source: 5, id: 30, text: '', isChecked: true },
      },
      // Password input value must be masked.
      {
        type: 3,
        timestamp: baseTimestamp + 2_500,
        data: { source: 5, id: 40, text: 'super-secret', isChecked: false },
      },
      // Dynamically added Delete button via Mutation.
      {
        type: 3,
        timestamp: baseTimestamp + 3_000,
        data: {
          source: 0,
          adds: [
            {
              parentId: 1,
              node: {
                id: 50,
                tagName: 'button',
                attributes: {},
                childNodes: [{ id: 51, textContent: 'Delete', childNodes: [] }],
              },
            },
          ],
        },
      },
      {
        type: 3,
        timestamp: baseTimestamp + 3_500,
        data: { source: 2, type: 2, id: 50 },
      },
    ];

    const entries = parseTimelineEntries(events);
    expect(entries).toHaveLength(5);

    expect(entries[0]).toMatchObject({
      kind: TimelineEntryKind.Interaction,
      interactionAction: InteractionAction.Click,
      targetLabel: 'button "Add Todo"',
      summary: 'Clicked button "Add Todo"',
    });

    expect(entries[1]).toMatchObject({
      kind: TimelineEntryKind.Interaction,
      interactionAction: InteractionAction.Input,
      offsetMs: 1_000,
      endOffsetMs: 1_600,
      inputValue: '333',
      summary: 'Typed "333" in input[placeholder="Enter todo"]',
    });

    expect(entries[2]).toMatchObject({
      kind: TimelineEntryKind.Interaction,
      interactionAction: InteractionAction.Check,
      summary: 'Checked input[type="checkbox"]',
    });

    expect(entries[3]).toMatchObject({
      kind: TimelineEntryKind.Interaction,
      interactionAction: InteractionAction.Input,
      inputValue: '••••••',
      summary: 'Typed "••••••" in input[name="secret"]',
    });

    expect(entries[4]).toMatchObject({
      kind: TimelineEntryKind.Interaction,
      interactionAction: InteractionAction.Click,
      targetLabel: 'button "Delete"',
      summary: 'Clicked button "Delete"',
    });
  });

  it('extracts lifecycle page_reload custom events and ignores unknown lifecycle types', () => {
    const baseTimestamp = 1_700_000_000_000;
    const events = [
      {
        type: 2,
        timestamp: baseTimestamp,
        data: { node: { id: 1, tagName: 'html', childNodes: [] } },
      },
      {
        type: 5,
        timestamp: baseTimestamp + 1_500,
        data: {
          tag: 'lifecycle',
          payload: {
            type: 'page_reload',
            url: 'http://localhost:5174/react-todo/',
            timestamp: baseTimestamp + 1_500,
          },
        },
      },
      {
        type: 5,
        timestamp: baseTimestamp + 2_000,
        data: {
          tag: 'lifecycle',
          payload: {
            type: 'page_reload',
            url: '',
            timestamp: baseTimestamp + 2_000,
          },
        },
      },
      {
        type: 5,
        timestamp: baseTimestamp + 2_500,
        data: {
          tag: 'lifecycle',
          payload: {
            type: 'unknown_marker',
          },
        },
      },
    ];

    const entries = parseTimelineEntries(events);
    expect(entries).toHaveLength(2);

    expect(entries[0]).toMatchObject({
      kind: TimelineEntryKind.Lifecycle,
      lifecycleType: LifecycleEventType.PageReload,
      offsetMs: 1_500,
      isError: false,
      url: 'http://localhost:5174/react-todo/',
      summary: 'Page refreshed (http://localhost:5174/react-todo/)',
    });

    expect(entries[1]).toMatchObject({
      kind: TimelineEntryKind.Lifecycle,
      lifecycleType: LifecycleEventType.PageReload,
      offsetMs: 2_000,
      isError: false,
      summary: 'Page refreshed',
    });
    expect(entries[1].url).toBeUndefined();
  });
});
