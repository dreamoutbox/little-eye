/**
 * Configuration options for initializing a `TraceRecorder` instance.
 *
 * @example
 * ```ts
 * const config: RecorderConfig = {
 *   endpoint: 'http://localhost:3001',
 *   flushIntervalMs: 3000,
 *   maxBatchSize: 25,
 *   captureConsole: true,
 *   captureNetwork: true,
 *   rrwebOptions: { maskAllInputs: true },
 * };
 * ```
 */
export interface RecorderConfig {
  /** Base URL (e.g. `http://localhost:3001`) or full `/v1/trace` endpoint URL. */
  endpoint: string;
  /** Interval in milliseconds between automatic periodic flushes (default: `5000`). */
  flushIntervalMs?: number;
  /** Maximum buffered event count before triggering an immediate flush (default: `50`). */
  maxBatchSize?: number;
  /** Whether to patch `console.*` and emit custom console events (default: `true`). */
  captureConsole?: boolean;
  /** Whether to patch `fetch` and `XMLHttpRequest` and emit custom network events (default: `true`). */
  captureNetwork?: boolean;
  /** Additional options passed directly to `rrweb.record()` (excluding `emit`). */
  rrwebOptions?: Omit<Record<string, unknown>, 'emit'>;
}
