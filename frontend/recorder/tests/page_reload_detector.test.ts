import { afterEach, describe, expect, it, vi } from 'vitest';
import { consumePageReloadDetection } from '../src/page_reload_detector';

describe('consumePageReloadDetection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns true once for PerformanceNavigationTiming reload entries and deduplicates repeated checks', () => {
    const reloadEntry = { type: 'reload' } as PerformanceNavigationTiming;
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([reloadEntry]);

    expect(consumePageReloadDetection()).toBe(true);
    expect(consumePageReloadDetection()).toBe(false);
  });

  it('returns false for non-reload navigation types', () => {
    const navigateEntry = { type: 'navigate' } as PerformanceNavigationTiming;
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([navigateEntry]);

    expect(consumePageReloadDetection()).toBe(false);
  });

  it('falls back to legacy performance.navigation.type === 1 when navigation timing entries are empty', () => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([]);
    const originalDescriptor = Object.getOwnPropertyDescriptor(performance, 'navigation');

    Object.defineProperty(performance, 'navigation', {
      value: { type: 1 },
      configurable: true,
    });

    try {
      expect(consumePageReloadDetection()).toBe(true);
      expect(consumePageReloadDetection()).toBe(false);
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(performance, 'navigation', originalDescriptor);
      } else {
        delete (performance as unknown as Record<string, unknown>).navigation;
      }
    }
  });
});
