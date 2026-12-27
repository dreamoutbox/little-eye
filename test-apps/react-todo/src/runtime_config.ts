import { INGEST_ENDPOINT } from './constants';

/** Runtime configuration injected into `window.__LITTLE_EYE_CONFIG__` by container startup. */
export interface DemoAppRuntimeConfig {
  /** Override ingest endpoint URL (e.g. `/v1/trace` or `http://<vps-ip>:3001/v1/trace`). */
  ingestEndpoint?: string;
}

declare global {
  interface Window {
    __LITTLE_EYE_CONFIG__?: DemoAppRuntimeConfig;
  }
}

/**
 * Resolves the ingest endpoint for `TraceRecorder`, preferring runtime container configuration
 * over the local development default.
 *
 * @returns Non-empty ingest endpoint URL or path.
 * @example
 * ```ts
 * const endpoint = resolveIngestEndpoint();
 * ```
 */
export function resolveIngestEndpoint(): string {
  const configured =
    typeof window !== 'undefined' ? window.__LITTLE_EYE_CONFIG__?.ingestEndpoint : undefined;
  const trimmed = configured?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : INGEST_ENDPOINT;
}
