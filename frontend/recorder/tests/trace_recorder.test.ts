import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TraceRecorder } from '../src/trace_recorder';

describe('TraceRecorder', () => {
  const originalFetch = globalThis.fetch;
  const originalSendBeacon = navigator.sendBeacon;
  const activeRecorders: TraceRecorder[] = [];

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    while (activeRecorders.length > 0) {
      activeRecorders.pop()?.stop();
    }
    globalThis.fetch = originalFetch;
    Object.defineProperty(navigator, 'sendBeacon', {
      value: originalSendBeacon,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it('batches rrweb events, flushes on maxBatchSize threshold, and carries anon_id', async () => {
    const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      requests.push({
        url,
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      });
      return new Response(JSON.stringify({ accepted_events: 1, chunks: 1 }), { status: 202 });
    }) as unknown as typeof fetch;

    const recorder = TraceRecorder.init({
      endpoint: 'http://localhost:3001',
      maxBatchSize: 2,
      flushIntervalMs: 60_000,
      captureConsole: true,
      captureNetwork: false,
    });
    activeRecorders.push(recorder);
    recorder.start();

    // Starting rrweb emits Meta + FullSnapshot (2 events), hitting maxBatchSize: 2.
    await vi.waitFor(() => {
      expect(requests.length).toBeGreaterThanOrEqual(1);
    });

    const firstBatch = requests[0];
    expect(firstBatch.url).toBe('http://localhost:3001/v1/trace');
    expect(firstBatch.body.anon_id).toBe(recorder.getAnonId());
    expect(firstBatch.body.session_id).toBe(recorder.getSessionId());
    expect(firstBatch.body.user_id).toBeNull();
    expect(Array.isArray(firstBatch.body.events)).toBe(true);
    expect((firstBatch.body.events as unknown[]).length).toBeGreaterThanOrEqual(2);
  });

  it('sends /v1/identify immediately and attaches user_id to subsequent batches', async () => {
    const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      requests.push({
        url,
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      });
      return new Response(JSON.stringify({ status: 'accepted' }), { status: 202 });
    }) as unknown as typeof fetch;

    const recorder = TraceRecorder.init({
      endpoint: 'http://localhost:3001/v1/trace',
      maxBatchSize: 100,
      flushIntervalMs: 60_000,
      captureConsole: true,
      captureNetwork: false,
    });
    activeRecorders.push(recorder);
    recorder.start();

    await recorder.flush();
    await recorder.identify('user-123');

    const identifyReq = requests.find((req) => req.url.endsWith('/v1/identify'));
    expect(identifyReq).toBeDefined();
    expect(identifyReq?.body).toMatchObject({
      session_id: recorder.getSessionId(),
      anon_id: recorder.getAnonId(),
      user_id: 'user-123',
    });

    console.info('logged in event');
    await recorder.flush();

    const traceBatchesAfterIdentify = requests.filter(
      (req) => req.url.endsWith('/v1/trace') && req.body.user_id === 'user-123',
    );
    expect(traceBatchesAfterIdentify.length).toBeGreaterThanOrEqual(1);
  });

  it('flushes via navigator.sendBeacon on visibilitychange to hidden', () => {
    globalThis.fetch = vi.fn(async () => new Response(null, { status: 202 })) as unknown as typeof fetch;
    const beaconMock = vi.fn((_url: string | URL, _data?: BodyInit | null) => true);
    Object.defineProperty(navigator, 'sendBeacon', {
      value: beaconMock,
      configurable: true,
      writable: true,
    });

    const recorder = TraceRecorder.init({
      endpoint: 'http://localhost:3001',
      maxBatchSize: 100,
      flushIntervalMs: 60_000,
      captureConsole: false,
      captureNetwork: false,
    });
    activeRecorders.push(recorder);
    recorder.start();

    Object.defineProperty(document, 'visibilityState', {
      value: 'hidden',
      configurable: true,
    });
    document.dispatchEvent(new Event('visibilitychange'));

    expect(beaconMock).toHaveBeenCalledTimes(1);
    expect(beaconMock.mock.calls[0][0]).toBe('http://localhost:3001/v1/trace');
  });

  it('emits a single lifecycle page_reload event on page refresh and deduplicates StrictMode remounts', async () => {
    const reloadEntry = { type: 'reload' } as PerformanceNavigationTiming;
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([reloadEntry]);

    const batches: Array<Record<string, unknown>> = [];
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      batches.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({ accepted_events: 1, chunks: 1 }), { status: 202 });
    }) as unknown as typeof fetch;

    const firstRecorder = TraceRecorder.init({
      endpoint: 'http://localhost:3001',
      maxBatchSize: 100,
      flushIntervalMs: 60_000,
      captureConsole: false,
      captureNetwork: false,
    });
    activeRecorders.push(firstRecorder);
    firstRecorder.start();
    await firstRecorder.flush();

    // Second start in the same reloaded document (e.g. React StrictMode double-mount).
    const secondRecorder = TraceRecorder.init({
      endpoint: 'http://localhost:3001',
      maxBatchSize: 100,
      flushIntervalMs: 60_000,
      captureConsole: false,
      captureNetwork: false,
    });
    activeRecorders.push(secondRecorder);
    secondRecorder.start();
    await secondRecorder.flush();

    const allEvents = batches.flatMap((batch) =>
      Array.isArray(batch.events) ? (batch.events as Array<Record<string, unknown>>) : [],
    );
    const reloadEvents = allEvents.filter((event) => {
      if (event.kind !== 'lifecycle') {
        return false;
      }
      const raw = event.raw as { data?: { tag?: string; payload?: { type?: string } } } | undefined;
      return raw?.data?.tag === 'lifecycle' && raw?.data?.payload?.type === 'page_reload';
    });

    expect(reloadEvents).toHaveLength(1);
    const payload = (
      reloadEvents[0].raw as { data: { payload: { type: string; url: string; timestamp: number } } }
    ).data.payload;
    expect(payload.type).toBe('page_reload');
    expect(typeof payload.url).toBe('string');
    expect(typeof payload.timestamp).toBe('number');
  });

  it('exposes window.TraceRecorder.init directly from the built IIFE bundle', () => {
    const bundlePath = resolve(import.meta.dirname, '../dist/recorder.global.js');
    const bundleCode = readFileSync(bundlePath, 'utf8');

    const dom = new JSDOM('<!doctype html><html><body><p>Hello</p></body></html>', {
      url: 'http://localhost:5173/',
      runScripts: 'outside-only',
    });
    const context = dom.getInternalVMContext();
    vm.runInContext(bundleCode, context);

    const globalApi = (dom.window as unknown as {
      TraceRecorder?: { init?: (cfg: { endpoint: string }) => TraceRecorder };
    }).TraceRecorder;

    expect(globalApi).toBeDefined();
    expect(typeof globalApi?.init).toBe('function');

    const instance = globalApi?.init?.({ endpoint: 'http://localhost:3001' });
    expect(instance).toBeDefined();
    expect(typeof instance?.start).toBe('function');
  });
});
