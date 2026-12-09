import type { NetworkTransport } from './enums/network_transport';

/**
 * Payload emitted inside rrweb custom events tagged with `CustomEventTag.Network`.
 */
export interface NetworkEventPayload {
  /** Underlying browser API (`fetch` or `xhr`). */
  transport: NetworkTransport;
  /** Uppercase HTTP method (e.g. `GET`, `POST`). */
  method: string;
  /** Resolved request URL. */
  url: string;
  /** HTTP status code, or `null` if the request failed before receiving a response. */
  status: number | null;
  /** Whether the request completed with a 2xx-3xx response (`true`) or failed/errored (`false`). */
  ok: boolean;
  /** Elapsed request duration in milliseconds. */
  durationMs: number;
  /** Error message when the request failed or threw, otherwise `null`. */
  error: string | null;
  /** Client Unix epoch timestamp in milliseconds when the request completed or failed. */
  timestamp: number;
}
