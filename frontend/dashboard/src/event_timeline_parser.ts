import {
  CONSOLE_ERROR_LEVEL,
  CUSTOM_EVENT_TAG_CONSOLE,
  CUSTOM_EVENT_TAG_NETWORK,
  HTTP_STATUS_ERROR_THRESHOLD,
  RRWEB_CUSTOM_EVENT_TYPE,
} from './constants';
import { TimelineEntryKind } from './enums/timeline_entry_kind';
import type { TimelineEntry } from './types/timeline_entry';

export type { TimelineEntry } from './types/timeline_entry';

interface RawCustomEvent {
  type: number;
  timestamp: number;
  data: {
    tag: string;
    payload?: Record<string, unknown>;
  };
}

/**
 * Extracts console and network custom events (`type === 5`) from a raw `rrweb` event stream,
 * computing playback-relative offsets (`offsetMs`) and error flags.
 *
 * @param events - Chronological array of raw `rrweb` JSON events for a session.
 * @returns Normalized `TimelineEntry` items in chronological order.
 * @example
 * ```ts
 * const entries = parseTimelineEntries(sessionEvents);
 * ```
 */
export function parseTimelineEntries(events: unknown[]): TimelineEntry[] {
  if (!Array.isArray(events) || events.length === 0) {
    return [];
  }

  const baseTimestamp = resolveBaseTimestamp(events);
  const entries: TimelineEntry[] = [];

  for (let index = 0; index < events.length; index += 1) {
    const customEvent = asCustomEvent(events[index]);
    if (!customEvent) {
      continue;
    }

    const offsetMs = Math.max(0, customEvent.timestamp - baseTimestamp);
    const parsed = buildTimelineEntry(customEvent, offsetMs, index);
    if (parsed) {
      entries.push(parsed);
    }
  }

  return entries;
}

function resolveBaseTimestamp(events: unknown[]): number {
  const firstRecord = events[0];
  if (isRecord(firstRecord) && typeof firstRecord.timestamp === 'number') {
    return firstRecord.timestamp;
  }
  return 0;
}

function asCustomEvent(candidate: unknown): RawCustomEvent | null {
  if (!isRecord(candidate)) {
    return null;
  }
  if (candidate.type !== RRWEB_CUSTOM_EVENT_TYPE || typeof candidate.timestamp !== 'number') {
    return null;
  }
  if (!isRecord(candidate.data) || typeof candidate.data.tag !== 'string') {
    return null;
  }

  return {
    type: candidate.type,
    timestamp: candidate.timestamp,
    data: {
      tag: candidate.data.tag,
      payload: isRecord(candidate.data.payload) ? candidate.data.payload : undefined,
    },
  };
}

function buildTimelineEntry(
  event: RawCustomEvent,
  offsetMs: number,
  index: number,
): TimelineEntry | null {
  const payload = event.data.payload ?? {};
  const id = `${event.data.tag}-${event.timestamp}-${index}`;

  if (event.data.tag === CUSTOM_EVENT_TAG_CONSOLE) {
    return parseConsoleEntry(id, event.timestamp, offsetMs, payload);
  }
  if (event.data.tag === CUSTOM_EVENT_TAG_NETWORK) {
    return parseNetworkEntry(id, event.timestamp, offsetMs, payload);
  }
  return null;
}

function parseConsoleEntry(
  id: string,
  timestamp: number,
  offsetMs: number,
  payload: Record<string, unknown>,
): TimelineEntry {
  const level = typeof payload.level === 'string' ? payload.level : 'log';
  const args = Array.isArray(payload.args) ? payload.args : [];
  const isError = level === CONSOLE_ERROR_LEVEL;
  const formattedArgs = formatConsoleArgs(args);

  return {
    id,
    kind: TimelineEntryKind.Console,
    timestamp,
    offsetMs,
    isError,
    level,
    args,
    summary: formattedArgs.length > 0 ? `[${level}] ${formattedArgs}` : `[${level}]`,
  };
}

function parseNetworkEntry(
  id: string,
  timestamp: number,
  offsetMs: number,
  payload: Record<string, unknown>,
): TimelineEntry {
  const transport = typeof payload.transport === 'string' ? payload.transport : 'fetch';
  const method = typeof payload.method === 'string' ? payload.method : 'GET';
  const url = typeof payload.url === 'string' ? payload.url : '';
  const status = typeof payload.status === 'number' ? payload.status : null;
  const ok = typeof payload.ok === 'boolean' ? payload.ok : status !== null && status < HTTP_STATUS_ERROR_THRESHOLD;
  const durationMs = typeof payload.durationMs === 'number' ? payload.durationMs : undefined;
  const error = typeof payload.error === 'string' ? payload.error : null;

  const isError =
    payload.ok === false || (status !== null && status >= HTTP_STATUS_ERROR_THRESHOLD);
  const statusLabel = status !== null ? String(status) : 'ERR';
  const durationSuffix = durationMs !== undefined ? ` (${Math.round(durationMs)}ms)` : '';
  const errorSuffix = error ? ` - ${error}` : '';

  return {
    id,
    kind: TimelineEntryKind.Network,
    timestamp,
    offsetMs,
    isError,
    transport,
    method,
    url,
    status,
    ok,
    durationMs,
    error,
    summary: `${method} ${url} -> ${statusLabel}${durationSuffix}${errorSuffix}`.trim(),
  };
}

function formatConsoleArgs(args: unknown[]): string {
  return args
    .map((item) => {
      if (typeof item === 'string') {
        return item;
      }
      if (item === null || item === undefined) {
        return String(item);
      }
      try {
        return JSON.stringify(item);
      } catch {
        return String(item);
      }
    })
    .join(' ');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
