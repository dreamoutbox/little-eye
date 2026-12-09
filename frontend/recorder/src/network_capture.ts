import { record } from 'rrweb';
import {
  DEFAULT_HTTP_METHOD,
  HTTP_ERROR_MIN,
  HTTP_SUCCESS_MIN,
} from './constants';
import { CustomEventTag } from './enums/custom_event_tag';
import { NetworkTransport } from './enums/network_transport';
import type { NetworkEventPayload } from './network_event_payload';

type FetchFn = typeof globalThis.fetch;
type XhrOpenFn = typeof XMLHttpRequest.prototype.open;
type XhrSendFn = typeof XMLHttpRequest.prototype.send;
type CustomNetworkEmitter = (tag: CustomEventTag, payload: NetworkEventPayload) => void;

interface XhrRequestMeta {
  method: string;
  url: string;
}

/**
 * Intercepts `fetch` and `XMLHttpRequest` calls and emits request/response summaries
 * into rrweb's custom event stream while ignoring the recorder's own ingest endpoints.
 *
 * @example
 * ```ts
 * const capture = new NetworkCapture(['http://localhost:3001/v1/trace']);
 * capture.install();
 * await fetch('https://example.com/api/items');
 * capture.uninstall();
 * ```
 */
export class NetworkCapture {
  private readonly ignoredUrls: Set<string>;
  private readonly emitCustomEvent: CustomNetworkEmitter;
  private readonly xhrMeta = new WeakMap<XMLHttpRequest, XhrRequestMeta>();
  private originalFetch: FetchFn | null = null;
  private originalXhrOpen: XhrOpenFn | null = null;
  private originalXhrSend: XhrSendFn | null = null;
  private installed = false;

  /**
   * Creates a `NetworkCapture` instance.
   *
   * @param ignoredUrls - Recorder endpoint URLs excluded from capture to prevent self-tracing loops.
   * @param emitCustomEvent - Optional callback invoked with captured network events; defaults to `rrweb.record.addCustomEvent`.
   */
  public constructor(ignoredUrls: string[], emitCustomEvent?: CustomNetworkEmitter) {
    this.ignoredUrls = new Set(ignoredUrls.map((url) => normalizeUrlForMatch(url)));
    this.emitCustomEvent = emitCustomEvent ?? defaultNetworkEmitter;
  }

  /**
   * Patches `globalThis.fetch` and `XMLHttpRequest.prototype` if available.
   */
  public install(): void {
    if (this.installed) {
      return;
    }

    this.installFetch();
    this.installXhr();
    this.installed = true;
  }

  /**
   * Restores `globalThis.fetch` and `XMLHttpRequest.prototype` to their original implementations.
   */
  public uninstall(): void {
    if (!this.installed) {
      return;
    }

    if (this.originalFetch) {
      globalThis.fetch = this.originalFetch;
      this.originalFetch = null;
    }
    if (this.originalXhrOpen && typeof XMLHttpRequest !== 'undefined') {
      XMLHttpRequest.prototype.open = this.originalXhrOpen;
      this.originalXhrOpen = null;
    }
    if (this.originalXhrSend && typeof XMLHttpRequest !== 'undefined') {
      XMLHttpRequest.prototype.send = this.originalXhrSend;
      this.originalXhrSend = null;
    }

    this.installed = false;
  }

  private installFetch(): void {
    if (typeof globalThis.fetch !== 'function') {
      return;
    }

    const originalFetch = globalThis.fetch;
    this.originalFetch = originalFetch;

    globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = extractFetchUrl(input);
      if (this.shouldIgnoreUrl(url)) {
        return originalFetch.call(globalThis, input, init);
      }

      const method = extractFetchMethod(input, init);
      const startTime = Date.now();

      return originalFetch.call(globalThis, input, init).then(
        (response) => {
          this.safeEmit({
            transport: NetworkTransport.Fetch,
            method,
            url,
            status: response.status,
            ok: response.ok,
            durationMs: Date.now() - startTime,
            error: null,
            timestamp: Date.now(),
          });
          return response;
        },
        (error: unknown) => {
          this.safeEmit({
            transport: NetworkTransport.Fetch,
            method,
            url,
            status: null,
            ok: false,
            durationMs: Date.now() - startTime,
            error: formatErrorMessage(error),
            timestamp: Date.now(),
          });
          throw error;
        },
      );
    };
  }

  private installXhr(): void {
    if (typeof XMLHttpRequest === 'undefined') {
      return;
    }

    const originalOpen = XMLHttpRequest.prototype.open;
    const originalSend = XMLHttpRequest.prototype.send;
    this.originalXhrOpen = originalOpen;
    this.originalXhrSend = originalSend;

    const capture = this;

    XMLHttpRequest.prototype.open = function patchedOpen(
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
      ...rest: unknown[]
    ): void {
      capture.xhrMeta.set(this, {
        method: String(method || DEFAULT_HTTP_METHOD).toUpperCase(),
        url: resolveAbsoluteUrl(String(url)),
      });
      const args: unknown[] = [method, url, ...rest];
      originalOpen.apply(this, args as Parameters<XhrOpenFn>);
    };

    XMLHttpRequest.prototype.send = function patchedSend(
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null,
    ): void {
      const meta = capture.xhrMeta.get(this);
      if (meta && !capture.shouldIgnoreUrl(meta.url)) {
        capture.attachXhrListeners(this, meta);
      }
      originalSend.call(this, body);
    };
  }

  private attachXhrListeners(xhr: XMLHttpRequest, meta: XhrRequestMeta): void {
    const startTime = Date.now();
    let failureReason: string | null = null;

    xhr.addEventListener('error', () => {
      failureReason = 'XMLHttpRequest network error';
    }, { once: true });
    xhr.addEventListener('timeout', () => {
      failureReason = 'XMLHttpRequest timeout';
    }, { once: true });
    xhr.addEventListener('abort', () => {
      failureReason = 'XMLHttpRequest aborted';
    }, { once: true });

    xhr.addEventListener('loadend', () => {
      const status = xhr.status > 0 ? xhr.status : null;
      const ok = status !== null && status >= HTTP_SUCCESS_MIN && status < HTTP_ERROR_MIN;
      const error = failureReason ?? (status === null ? 'XMLHttpRequest network error' : null);

      this.safeEmit({
        transport: NetworkTransport.Xhr,
        method: meta.method,
        url: meta.url,
        status,
        ok,
        durationMs: Date.now() - startTime,
        error,
        timestamp: Date.now(),
      });
    }, { once: true });
  }

  private shouldIgnoreUrl(url: string): boolean {
    const normalized = normalizeUrlForMatch(url);
    for (const ignored of this.ignoredUrls) {
      if (normalized === ignored || normalized.startsWith(`${ignored}?`)) {
        return true;
      }
    }
    return false;
  }

  private safeEmit(payload: NetworkEventPayload): void {
    try {
      this.emitCustomEvent(CustomEventTag.Network, payload);
    } catch {
      // Never propagate capture failures to application network handlers.
    }
  }
}

function defaultNetworkEmitter(tag: CustomEventTag, payload: NetworkEventPayload): void {
  try {
    record.addCustomEvent(tag, payload);
  } catch {
    // Ignore events emitted after rrweb stops recording.
  }
}

function extractFetchUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return resolveAbsoluteUrl(input);
  }
  if (input instanceof URL) {
    return input.toString();
  }
  if (typeof Request !== 'undefined' && input instanceof Request) {
    return input.url;
  }
  if (typeof input === 'object' && input !== null && 'url' in input) {
    return resolveAbsoluteUrl(String((input as { url: unknown }).url));
  }
  return String(input);
}

function extractFetchMethod(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) {
    return init.method.toUpperCase();
  }
  if (typeof Request !== 'undefined' && input instanceof Request && input.method) {
    return input.method.toUpperCase();
  }
  if (typeof input === 'object' && input !== null && 'method' in input) {
    const candidate = (input as { method?: unknown }).method;
    if (typeof candidate === 'string' && candidate.length > 0) {
      return candidate.toUpperCase();
    }
  }
  return DEFAULT_HTTP_METHOD;
}

function resolveAbsoluteUrl(rawUrl: string): string {
  try {
    const base = typeof globalThis.location !== 'undefined' ? globalThis.location.href : undefined;
    return base ? new URL(rawUrl, base).toString() : rawUrl;
  } catch {
    return rawUrl;
  }
}

function normalizeUrlForMatch(rawUrl: string): string {
  const resolved = resolveAbsoluteUrl(rawUrl);
  try {
    const parsed = new URL(resolved);
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return resolved.split('#')[0].split('?')[0].replace(/\/+$/, '');
  }
}

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
