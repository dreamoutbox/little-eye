import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ReplayController } from '../src/components/ReplayController';

describe('ReplayController', () => {
  it('renders actual wall-clock times and shows a YouTube-style tooltip bubble while scrubbing', () => {
    const startMs = new Date(2026, 11, 27, 9, 10, 0, 0).getTime();
    const totalDurationMs = 60_000;
    const onSeek = vi.fn();

    render(
      <ReplayController
        isPlaying={false}
        currentOffsetMs={15_000}
        totalDurationMs={totalDurationMs}
        sessionStartMs={startMs}
        speed={1}
        skipInactive={true}
        isFullscreen={false}
        inactivePeriods={[]}
        timelineEntries={[]}
        skipNotice={null}
        onTogglePlay={vi.fn()}
        onSeek={onSeek}
        onSpeedChange={vi.fn()}
        onToggleSkipInactive={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    expect(screen.getByText('09:10:15')).toBeInTheDocument();
    expect(screen.getByText('09:11:00')).toBeInTheDocument();

    const slider = screen.getByRole('slider', { name: 'Replay timeline' });
    vi.spyOn(slider, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 200,
      bottom: 20,
      width: 200,
      height: 20,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    fireEvent.pointerMove(slider, { clientX: 100 });
    expect(screen.getByRole('tooltip')).toHaveTextContent('09:10:30');

    fireEvent.pointerDown(slider, { clientX: 100, pointerId: 1 });
    expect(onSeek).toHaveBeenCalledWith(30_000);

    fireEvent.pointerUp(slider, { clientX: 100, pointerId: 1 });
    fireEvent.pointerLeave(slider);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('omits idle gaps from the seek bar when skip inactive is enabled', () => {
    const startMs = new Date(2026, 11, 27, 9, 10, 0, 0).getTime();
    const idlePeriods = [
      { startMs: 10_000, endMs: 50_000 },
      { startMs: 60_000, endMs: 120_000 },
    ];
    const onSeek = vi.fn();

    const { container, rerender } = render(
      <ReplayController
        isPlaying={false}
        currentOffsetMs={5_000}
        totalDurationMs={120_000}
        sessionStartMs={startMs}
        speed={1}
        skipInactive={true}
        isFullscreen={false}
        inactivePeriods={idlePeriods}
        timelineEntries={[]}
        skipNotice={null}
        onTogglePlay={vi.fn()}
        onSeek={onSeek}
        onSpeedChange={vi.fn()}
        onToggleSkipInactive={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    const slider = screen.getByRole('slider', { name: 'Replay timeline' });
    // Active total is 20s ([0,10s] + [50s,60s]); trailing idle is omitted.
    expect(slider).toHaveAttribute('aria-valuemax', '20000');
    expect(screen.getByText('09:11:00')).toBeInTheDocument();
    expect(container.querySelectorAll('.replay-idle-segment')).toHaveLength(0);
    expect(container.querySelectorAll('.replay-skip-seam')).toHaveLength(1);

    vi.spyOn(slider, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 200,
      bottom: 20,
      width: 200,
      height: 20,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // 75% across compressed bar = 15s active = 55s real (09:10:55).
    fireEvent.pointerMove(slider, { clientX: 150 });
    expect(screen.getByRole('tooltip')).toHaveTextContent('09:10:55');

    fireEvent.pointerDown(slider, { clientX: 150, pointerId: 1 });
    expect(onSeek).toHaveBeenCalledWith(55_000);

    // Toggling skip inactive off restores the full linear bar and shaded idle segments.
    rerender(
      <ReplayController
        isPlaying={false}
        currentOffsetMs={5_000}
        totalDurationMs={120_000}
        sessionStartMs={startMs}
        speed={1}
        skipInactive={false}
        isFullscreen={false}
        inactivePeriods={idlePeriods}
        timelineEntries={[]}
        skipNotice={null}
        onTogglePlay={vi.fn()}
        onSeek={onSeek}
        onSpeedChange={vi.fn()}
        onToggleSkipInactive={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    expect(slider).toHaveAttribute('aria-valuemax', '120000');
    expect(screen.getByText('09:12:00')).toBeInTheDocument();
    expect(container.querySelectorAll('.replay-idle-segment')).toHaveLength(2);
    expect(container.querySelectorAll('.replay-skip-seam')).toHaveLength(0);
  });
});
