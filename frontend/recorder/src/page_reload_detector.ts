const PERFORMANCE_ENTRY_TYPE_NAVIGATION = 'navigation';
const NAVIGATION_TYPE_RELOAD = 'reload';
const LEGACY_NAVIGATION_TYPE_RELOAD = 1;

interface NavigationTimingLike {
  type?: string;
}

interface LegacyNavigationLike {
  type?: number;
}

// Tracks navigation objects already consumed so React StrictMode double-mounts or stop/start
// cycles within the same document load do not emit duplicate reload markers.
const recordedNavigationSources = new WeakSet<object>();

/**
 * Detects whether the current page load resulted from a browser refresh/reload and consumes
 * the detection so at most one reload marker is emitted per document load.
 *
 * Uses `PerformanceNavigationTiming` (`type === 'reload'`) with a fallback to the deprecated
 * `performance.navigation.type === 1` for older environments.
 *
 * @returns `true` once per reloaded document load; `false` for initial navigations or repeated calls.
 * @example
 * ```ts
 * if (consumePageReloadDetection()) {
 *   emitLifecycleReload();
 * }
 * ```
 */
export function consumePageReloadDetection(): boolean {
  if (typeof performance === 'undefined') {
    return false;
  }

  const modernEntry = readNavigationTimingEntry();
  if (modernEntry) {
    return consumeIfReload(modernEntry, modernEntry.type === NAVIGATION_TYPE_RELOAD);
  }

  const legacyNav = (performance as { navigation?: LegacyNavigationLike }).navigation;
  if (legacyNav && typeof legacyNav === 'object') {
    return consumeIfReload(legacyNav, legacyNav.type === LEGACY_NAVIGATION_TYPE_RELOAD);
  }

  return false;
}

function readNavigationTimingEntry(): NavigationTimingLike | null {
  if (typeof performance.getEntriesByType !== 'function') {
    return null;
  }
  try {
    const entries = performance.getEntriesByType(PERFORMANCE_ENTRY_TYPE_NAVIGATION);
    const first = entries[0];
    if (first && typeof first === 'object') {
      return first as NavigationTimingLike;
    }
  } catch {
    return null;
  }
  return null;
}

function consumeIfReload(source: object, isReload: boolean): boolean {
  if (!isReload || recordedNavigationSources.has(source)) {
    return false;
  }
  recordedNavigationSources.add(source);
  return true;
}
