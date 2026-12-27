import { DEFAULT_API_BASE_URL } from './constants';

/** Runtime configuration injected into `window.__LITTLE_EYE_CONFIG__` by container startup. */
export interface DashboardRuntimeConfig {
  /** Default `api-server` base URL configured for the deployed environment. */
  apiBaseUrl?: string;
}

declare global {
  interface Window {
    __LITTLE_EYE_CONFIG__?: DashboardRuntimeConfig;
  }
}

/**
 * Resolves the default `api-server` base URL, preferring runtime container configuration
 * over the local development fallback.
 *
 * @returns Non-empty base URL string for `api-server`.
 * @example
 * ```ts
 * const defaultUrl = resolveDefaultApiBaseUrl();
 * ```
 */
export function resolveDefaultApiBaseUrl(): string {
  const configured =
    typeof window !== 'undefined' ? window.__LITTLE_EYE_CONFIG__?.apiBaseUrl : undefined;
  const trimmed = configured?.trim().replace(/\/+$/, '') ?? '';
  return trimmed.length > 0 ? trimmed : DEFAULT_API_BASE_URL;
}
