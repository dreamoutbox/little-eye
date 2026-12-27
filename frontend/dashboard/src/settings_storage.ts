import {
  STORAGE_API_BASE_URL,
  STORAGE_API_KEY,
} from './constants';
import { resolveDefaultApiBaseUrl } from './runtime_config';
import type { DashboardSettings } from './types/dashboard_settings';

/**
 * Loads dashboard connection settings from browser `localStorage`, applying defaults when unset.
 *
 * @returns Normalized `DashboardSettings` object.
 * @example
 * ```ts
 * const settings = loadDashboardSettings();
 * ```
 */
export function loadDashboardSettings(): DashboardSettings {
  const storedBaseUrl = safeReadStorage(STORAGE_API_BASE_URL);
  const storedApiKey = safeReadStorage(STORAGE_API_KEY);

  return {
    apiBaseUrl: normalizeApiBaseUrl(storedBaseUrl ?? resolveDefaultApiBaseUrl()),
    apiKey: storedApiKey?.trim() ?? '',
  };
}

/**
 * Persists dashboard connection settings into browser `localStorage`.
 *
 * @param settings - API base URL and `X-API-Key` values to persist.
 * @returns Normalized `DashboardSettings` actually written.
 * @example
 * ```ts
 * const saved = saveDashboardSettings({ apiBaseUrl: 'http://localhost:3002', apiKey: 'secret' });
 * ```
 */
export function saveDashboardSettings(settings: DashboardSettings): DashboardSettings {
  const normalized: DashboardSettings = {
    apiBaseUrl: normalizeApiBaseUrl(settings.apiBaseUrl),
    apiKey: settings.apiKey.trim(),
  };

  safeWriteStorage(STORAGE_API_BASE_URL, normalized.apiBaseUrl);
  safeWriteStorage(STORAGE_API_KEY, normalized.apiKey);

  return normalized;
}

/**
 * Normalizes a user-provided API base URL by trimming whitespace and trailing slashes.
 *
 * @param rawUrl - Candidate URL input string.
 * @returns Normalized URL, falling back to `DEFAULT_API_BASE_URL` when empty.
 */
export function normalizeApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : resolveDefaultApiBaseUrl();
}

function safeReadStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    if (value.length === 0) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or sandbox restrictions.
  }
}
