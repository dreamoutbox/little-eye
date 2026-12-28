import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TimelineSidePanel } from '../src/components/TimelineSidePanel';
import { InteractionAction } from '../src/enums/interaction_action';
import { LifecycleEventType } from '../src/enums/lifecycle_event_type';
import { TimelineEntryKind } from '../src/enums/timeline_entry_kind';
import type { TimelineEntry } from '../src/types/timeline_entry';

function makeLocalTime(hours: number, minutes: number, seconds: number): number {
  return new Date(2026, 11, 27, hours, minutes, seconds, 0).getTime();
}

const SAMPLE_ENTRIES: TimelineEntry[] = [
  {
    id: 'console-1',
    kind: TimelineEntryKind.Console,
    timestamp: makeLocalTime(9, 5, 0),
    offsetMs: 5_000,
    isError: true,
    level: 'error',
    args: ['Deliberate error'],
    summary: '[error] Deliberate error',
  },
  {
    id: 'net-1',
    kind: TimelineEntryKind.Network,
    timestamp: makeLocalTime(9, 12, 0),
    offsetMs: 12_000,
    isError: true,
    transport: 'fetch',
    method: 'GET',
    url: '/api/missing',
    status: 404,
    ok: false,
    durationMs: 18,
    error: null,
    summary: 'GET /api/missing -> 404 (18ms)',
  },
  {
    id: 'click-1',
    kind: TimelineEntryKind.Interaction,
    timestamp: makeLocalTime(9, 25, 0),
    offsetMs: 25_000,
    isError: false,
    interactionAction: InteractionAction.Click,
    targetLabel: 'button "Add Todo"',
    summary: 'Clicked button "Add Todo"',
  },
  {
    id: 'lifecycle-1',
    kind: TimelineEntryKind.Lifecycle,
    timestamp: makeLocalTime(9, 18, 0),
    offsetMs: 18_000,
    isError: false,
    lifecycleType: LifecycleEventType.PageReload,
    url: 'http://localhost:5174/react-todo/',
    summary: 'Page refreshed (http://localhost:5174/react-todo/)',
  },
];

describe('TimelineSidePanel', () => {
  it('filters entries by search text, time range, and tab, and seeks on click', () => {
    const onSeek = vi.fn();
    render(
      <TimelineSidePanel
        entries={SAMPLE_ENTRIES}
        currentOffsetMs={10_000}
        sessionStartMs={makeLocalTime(9, 0, 0)}
        onSeek={onSeek}
      />,
    );

    expect(screen.getByText('[error] Deliberate error')).toBeInTheDocument();
    expect(screen.getByText('/api/missing')).toBeInTheDocument();
    expect(screen.getByText('Clicked button "Add Todo"')).toBeInTheDocument();

    // Filter by wall-clock time range 09:00:00 - 09:20:00.
    fireEvent.change(screen.getByLabelText('From time'), { target: { value: '09:00:00' } });
    fireEvent.change(screen.getByLabelText('To time'), { target: { value: '09:20:00' } });

    expect(screen.getByText('[error] Deliberate error')).toBeInTheDocument();
    expect(screen.getByText('/api/missing')).toBeInTheDocument();
    expect(screen.queryByText('Clicked button "Add Todo"')).not.toBeInTheDocument();

    // Narrow further with text search.
    fireEvent.change(screen.getByLabelText('Filter logs'), { target: { value: 'missing' } });
    expect(screen.queryByText('[error] Deliberate error')).not.toBeInTheDocument();
    expect(screen.getByText('/api/missing')).toBeInTheDocument();

    // Clicking the row invokes seek with exact offset.
    fireEvent.click(screen.getByText('/api/missing'));
    expect(onSeek).toHaveBeenCalledWith(12_000);

    // Clear filters and open Interactions tab.
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    fireEvent.click(screen.getByRole('tab', { name: /Interactions/i }));
    expect(screen.getByText('Clicked button "Add Todo"')).toBeInTheDocument();
    expect(screen.queryByText('/api/missing')).not.toBeInTheDocument();

    // Open Lifecycle tab and verify page refresh entry renders with page.reload badge.
    fireEvent.click(screen.getByRole('tab', { name: /Lifecycle/i }));
    expect(
      screen.getByText('Page refreshed (http://localhost:5174/react-todo/)'),
    ).toBeInTheDocument();
    expect(screen.getByText('page.reload')).toBeInTheDocument();
    expect(screen.queryByText('Clicked button "Add Todo"')).not.toBeInTheDocument();
  });
});
