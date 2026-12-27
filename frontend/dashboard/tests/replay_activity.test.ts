import { describe, expect, it } from 'vitest';
import { findInactivePeriods, findSkipTargetMs } from '../src/replay_activity';

describe('findInactivePeriods', () => {
  it('returns empty array when fewer than two events exist', () => {
    expect(findInactivePeriods([])).toEqual([]);
    expect(findInactivePeriods([{ type: 2, timestamp: 1000 }])).toEqual([]);
  });

  it('detects mid-session and trailing idle periods while treating custom events as active', () => {
    const start = 1_700_000_000_000;
    const events = [
      { type: 2, timestamp: start },
      { type: 3, timestamp: start + 1_000, data: { source: 2, type: 2 } },
      // Idle gap from 1s -> 12s (11s > 4s threshold).
      { type: 5, timestamp: start + 12_000, data: { tag: 'console', payload: {} } },
      // Active interaction at 14s (2s gap, not idle).
      { type: 3, timestamp: start + 14_000, data: { source: 1 } },
      // Trailing mutation-only event at 60s leaves trailing idle 14s -> 60s.
      { type: 3, timestamp: start + 60_000, data: { source: 0 } },
    ];

    const periods = findInactivePeriods(events, 4_000);
    expect(periods).toEqual([
      { startMs: 1_000, endMs: 12_000 },
      { startMs: 14_000, endMs: 60_000 },
    ]);
  });
});

describe('findSkipTargetMs', () => {
  const periods = [
    { startMs: 1_000, endMs: 12_000 },
    { startMs: 14_000, endMs: 60_000 },
  ];

  it('returns null before the post-buffer window or after landing offset', () => {
    expect(findSkipTargetMs(1_100, 60_000, periods)).toBeNull();
    expect(findSkipTargetMs(11_800, 60_000, periods)).toBeNull();
  });

  it('jumps just before the next active event for mid-session idle gaps', () => {
    const target = findSkipTargetMs(2_000, 60_000, periods);
    expect(target).toEqual({
      targetMs: 11_750,
      skippedMs: 9_750,
      reachedEnd: false,
    });
  });

  it('jumps to session end and marks reachedEnd for trailing idle gaps', () => {
    const target = findSkipTargetMs(20_000, 60_000, periods);
    expect(target).toEqual({
      targetMs: 60_000,
      skippedMs: 40_000,
      reachedEnd: true,
    });
  });
});
