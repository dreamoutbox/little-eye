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
});
