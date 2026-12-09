/**
 * Persisted dashboard connection settings stored in browser `localStorage`.
 */
export interface DashboardSettings {
  /** Base URL of `api-server` without trailing slash. */
  apiBaseUrl: string;
  /** Static `X-API-Key` secret attached to API requests. */
  apiKey: string;
}
