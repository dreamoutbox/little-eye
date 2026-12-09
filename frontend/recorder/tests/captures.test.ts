import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConsoleCapture } from '../src/console_capture';
import type { ConsoleEventPayload } from '../src/console_event_payload';
import { ConsoleLevel } from '../src/enums/console_level';
import { CustomEventTag } from '../src/enums/custom_event_tag';
import { NetworkTransport } from '../src/enums/network_transport';
import { NetworkCapture } from '../src/network_capture';
import type { NetworkEventPayload } from '../src/network_event_payload';

describe('ConsoleCapture', () => {
  const originalConsoleLog = console.log;
  const originalConsoleError = console.error;

  afterEach(() => {
    console.log = originalConsoleLog;
    console.error = originalConsoleError;
  });

  it('captures console logs, serializes errors and circular objects, and restores originals on uninstall', () => {
    const captured: Array<{ tag: CustomEventTag; payload: ConsoleEventPayload }> = [];
    const origSpy = vi.fn();
    console.error = origSpy;

    const capture = new ConsoleCapture((tag, payload) => {
      captured.push({ tag, payload });
    });

    capture.install();
    const circular: Record<string, unknown> = { name: 'node' };
    circular.self = circular;
    const err = new Error('broken widget');

    console.error('failed', err, circular);

    expect(origSpy).toHaveBeenCalledTimes(1);
    expect(captured).toHaveLength(1);
    expect(captured[0].tag).toBe(CustomEventTag.Console);
    expect(captured[0].payload.level).toBe(ConsoleLevel.Error);
    expect(captured[0].payload.args[0]).toBe('failed');
    expect(captured[0].payload.args[1]).toMatchObject({
      name: 'Error',
      message: 'broken widget',
    });
    expect(captured[0].payload.args[2]).toEqual({
      name: 'node',
      self: '[Circular]',
    });

    capture.uninstall();
    expect(console.error).toBe(origSpy);
  });
});

describe('NetworkCapture', () => {
  const originalFetch = globalThis.fetch;
  const originalXhrOpen = XMLHttpRequest.prototype.open;
  const originalXhrSend = XMLHttpRequest.prototype.send;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    XMLHttpRequest.prototype.open = originalXhrOpen;
    XMLHttpRequest.prototype.send = originalXhrSend;
    vi.restoreAllMocks();
  });

  it('captures fetch success and failure while skipping ignored ingest endpoints', async () => {
    const captured: Array<{ tag: CustomEventTag; payload: NetworkEventPayload }> = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/fail')) {
        throw new Error('network down');
      }
      return new Response('ok', { status: 201 });
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const capture = new NetworkCapture(
      ['http://localhost:3001/v1/trace', 'http://localhost:3001/v1/identify'],
      (tag, payload) => {
        captured.push({ tag, payload });
      },
    );

    capture.install();

    // Self-endpoints must be skipped to prevent infinite recursion.
    await globalThis.fetch('http://localhost:3001/v1/trace', { method: 'POST' });
    await globalThis.fetch('http://localhost:3001/v1/identify', { method: 'POST' });
    expect(captured).toHaveLength(0);

    await globalThis.fetch('https://api.example.com/todos', { method: 'POST' });
    await expect(globalThis.fetch('https://api.example.com/fail')).rejects.toThrow('network down');

    expect(captured).toHaveLength(2);
    expect(captured[0].payload).toMatchObject({
      transport: NetworkTransport.Fetch,
      method: 'POST',
      url: 'https://api.example.com/todos',
      status: 201,
      ok: true,
      error: null,
    });
    expect(captured[1].payload).toMatchObject({
      transport: NetworkTransport.Fetch,
      method: 'GET',
      url: 'https://api.example.com/fail',
      status: null,
      ok: false,
      error: 'network down',
    });

    capture.uninstall();
    expect(globalThis.fetch).toBe(mockFetch);
  });

  it('captures XMLHttpRequest requests and restores prototypes on uninstall', () => {
    const captured: NetworkEventPayload[] = [];
    const capture = new NetworkCapture(
      ['http://localhost:3001/v1/trace'],
      (_tag, payload) => {
        captured.push(payload);
      },
    );

    capture.install();

    const xhr = new XMLHttpRequest();
    xhr.open('PUT', 'https://api.example.com/item/1');
    Object.defineProperty(xhr, 'status', { value: 500, configurable: true });
    xhr.send('payload');
    xhr.dispatchEvent(new Event('loadend'));

    expect(captured).toHaveLength(1);
    expect(captured[0]).toMatchObject({
      transport: NetworkTransport.Xhr,
      method: 'PUT',
      url: 'https://api.example.com/item/1',
      status: 500,
      ok: false,
    });

    capture.uninstall();
    expect(XMLHttpRequest.prototype.open).toBe(originalXhrOpen);
    expect(XMLHttpRequest.prototype.send).toBe(originalXhrSend);
  });
});
