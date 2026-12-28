import {
  CONSOLE_ERROR_LEVEL,
  CUSTOM_EVENT_TAG_CONSOLE,
  CUSTOM_EVENT_TAG_LIFECYCLE,
  CUSTOM_EVENT_TAG_NETWORK,
  HTTP_STATUS_ERROR_THRESHOLD,
  INPUT_COALESCE_WINDOW_MS,
  RRWEB_CUSTOM_EVENT_TYPE,
  RRWEB_FULL_SNAPSHOT_TYPE,
  RRWEB_INCREMENTAL_SNAPSHOT_TYPE,
  RRWEB_MOUSE_CLICK,
  RRWEB_MOUSE_CONTEXT_MENU,
  RRWEB_MOUSE_DBL_CLICK,
  RRWEB_SOURCE_INPUT,
  RRWEB_SOURCE_MOUSE_INTERACTION,
  RRWEB_SOURCE_MUTATION,
} from './constants';
import { InteractionAction } from './enums/interaction_action';
import { LifecycleEventType } from './enums/lifecycle_event_type';
import { TimelineEntryKind } from './enums/timeline_entry_kind';
import { RrwebNodeIndex } from './rrweb_node_index';
import type { TimelineEntry } from './types/timeline_entry';

export type { TimelineEntry } from './types/timeline_entry';

const MASKED_PASSWORD_VALUE = '••••••';
const CHECKABLE_INPUT_TYPES = new Set(['checkbox', 'radio']);

/**
 * Extracts console, network, and user interaction entries (clicks, inputs, toggles) from a raw
 * `rrweb` event stream, computing playback-relative offsets (`offsetMs`) and error flags.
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
  const nodeIndex = new RrwebNodeIndex();
  const entries: TimelineEntry[] = [];

  for (let index = 0; index < events.length; index += 1) {
    const rawEvent = events[index];
    if (!isRecord(rawEvent) || typeof rawEvent.timestamp !== 'number') {
      continue;
    }

    const offsetMs = Math.max(0, rawEvent.timestamp - baseTimestamp);
    const data = isRecord(rawEvent.data) ? rawEvent.data : null;

    if (rawEvent.type === RRWEB_FULL_SNAPSHOT_TYPE && data) {
      nodeIndex.ingestFullSnapshot(data.node);
      continue;
    }

    if (rawEvent.type === RRWEB_CUSTOM_EVENT_TYPE && data && typeof data.tag === 'string') {
      const payload = isRecord(data.payload) ? data.payload : {};
      const customEntry = buildCustomEntry(data.tag, payload, rawEvent.timestamp, offsetMs, index);
      if (customEntry) {
        entries.push(customEntry);
      }
      continue;
    }

    if (rawEvent.type === RRWEB_INCREMENTAL_SNAPSHOT_TYPE && data) {
      processIncrementalSnapshot(data, rawEvent.timestamp, offsetMs, index, nodeIndex, entries);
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

function processIncrementalSnapshot(
  data: Record<string, unknown>,
  timestamp: number,
  offsetMs: number,
  index: number,
  nodeIndex: RrwebNodeIndex,
  entries: TimelineEntry[],
): void {
  const source = data.source;
  if (source === RRWEB_SOURCE_MUTATION) {
    nodeIndex.ingestMutation(data);
    return;
  }

  if (source === RRWEB_SOURCE_MOUSE_INTERACTION) {
    const entry = parseMouseInteractionEntry(data, timestamp, offsetMs, index, nodeIndex);
    if (entry) {
      entries.push(entry);
    }
    return;
  }

  if (source === RRWEB_SOURCE_INPUT) {
    appendInputInteractionEntry(data, timestamp, offsetMs, index, nodeIndex, entries);
  }
}

function buildCustomEntry(
  tag: string,
  payload: Record<string, unknown>,
  timestamp: number,
  offsetMs: number,
  index: number,
): TimelineEntry | null {
  const id = `${tag}-${timestamp}-${index}`;
  if (tag === CUSTOM_EVENT_TAG_CONSOLE) {
    return parseConsoleEntry(id, timestamp, offsetMs, payload);
  }
  if (tag === CUSTOM_EVENT_TAG_NETWORK) {
    return parseNetworkEntry(id, timestamp, offsetMs, payload);
  }
  if (tag === CUSTOM_EVENT_TAG_LIFECYCLE) {
    return parseLifecycleEntry(id, timestamp, offsetMs, payload);
  }
  return null;
}

function parseMouseInteractionEntry(
  data: Record<string, unknown>,
  timestamp: number,
  offsetMs: number,
  index: number,
  nodeIndex: RrwebNodeIndex,
): TimelineEntry | null {
  const action = mapMouseInteractionAction(data.type);
  if (!action || typeof data.id !== 'number') {
    return null;
  }

  const targetLabel = nodeIndex.describeNode(data.id);
  const verb = formatMouseActionVerb(action);

  return {
    id: `interaction-${action}-${timestamp}-${index}`,
    kind: TimelineEntryKind.Interaction,
    timestamp,
    offsetMs,
    isError: false,
    interactionAction: action,
    targetLabel,
    targetNodeId: data.id,
    summary: `${verb} ${targetLabel}`,
  };
}

function appendInputInteractionEntry(
  data: Record<string, unknown>,
  timestamp: number,
  offsetMs: number,
  index: number,
  nodeIndex: RrwebNodeIndex,
  entries: TimelineEntry[],
): void {
  if (typeof data.id !== 'number') {
    return;
  }

  const targetLabel = nodeIndex.describeNode(data.id);
  const inputType = nodeIndex.getInputType(data.id);
  const isCheckable = inputType !== null && CHECKABLE_INPUT_TYPES.has(inputType);

  if (isCheckable) {
    const isChecked = data.isChecked === true;
    const action = isChecked ? InteractionAction.Check : InteractionAction.Uncheck;
    entries.push({
      id: `interaction-${action}-${timestamp}-${index}`,
      kind: TimelineEntryKind.Interaction,
      timestamp,
      offsetMs,
      isError: false,
      interactionAction: action,
      targetLabel,
      targetNodeId: data.id,
      summary: `${isChecked ? 'Checked' : 'Unchecked'} ${targetLabel}`,
    });
    return;
  }

  const rawText = typeof data.text === 'string' ? data.text : '';
  const displayValue = inputType === 'password' ? MASKED_PASSWORD_VALUE : rawText;
  const previous = entries[entries.length - 1];

  if (shouldCoalesceInput(previous, data.id, offsetMs)) {
    const lastOffset = previous.endOffsetMs ?? previous.offsetMs;
    previous.endOffsetMs = Math.max(lastOffset, offsetMs);
    previous.inputValue = displayValue;
    previous.summary = formatInputSummary(displayValue, targetLabel);
    return;
  }

  entries.push({
    id: `interaction-input-${timestamp}-${index}`,
    kind: TimelineEntryKind.Interaction,
    timestamp,
    offsetMs,
    endOffsetMs: offsetMs,
    isError: false,
    interactionAction: InteractionAction.Input,
    targetLabel,
    inputValue: displayValue,
    targetNodeId: data.id,
    summary: formatInputSummary(displayValue, targetLabel),
  });
}

function shouldCoalesceInput(
  previous: TimelineEntry | undefined,
  nodeId: number,
  currentOffsetMs: number,
): previous is TimelineEntry {
  if (!previous) {
    return false;
  }
  if (
    previous.kind !== TimelineEntryKind.Interaction ||
    previous.interactionAction !== InteractionAction.Input
  ) {
    return false;
  }
  if (previous.targetNodeId !== nodeId) {
    return false;
  }
  const previousEnd = previous.endOffsetMs ?? previous.offsetMs;
  return currentOffsetMs - previousEnd <= INPUT_COALESCE_WINDOW_MS;
}

function mapMouseInteractionAction(rawType: unknown): InteractionAction | null {
  switch (rawType) {
    case RRWEB_MOUSE_CLICK:
      return InteractionAction.Click;
    case RRWEB_MOUSE_DBL_CLICK:
      return InteractionAction.DblClick;
    case RRWEB_MOUSE_CONTEXT_MENU:
      return InteractionAction.ContextMenu;
    default:
      return null;
  }
}

function formatMouseActionVerb(action: InteractionAction): string {
  switch (action) {
    case InteractionAction.DblClick:
      return 'Double-clicked';
    case InteractionAction.ContextMenu:
      return 'Right-clicked';
    default:
      return 'Clicked';
  }
}

function formatInputSummary(displayValue: string, targetLabel: string): string {
  if (displayValue.length === 0) {
    return `Cleared ${targetLabel}`;
  }
  return `Typed "${displayValue}" in ${targetLabel}`;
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
  const ok =
    typeof payload.ok === 'boolean'
      ? payload.ok
      : status !== null && status < HTTP_STATUS_ERROR_THRESHOLD;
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

function parseLifecycleEntry(
  id: string,
  timestamp: number,
  offsetMs: number,
  payload: Record<string, unknown>,
): TimelineEntry | null {
  if (payload.type !== LifecycleEventType.PageReload) {
    return null;
  }

  const url =
    typeof payload.url === 'string' && payload.url.trim().length > 0
      ? payload.url.trim()
      : undefined;

  return {
    id,
    kind: TimelineEntryKind.Lifecycle,
    timestamp,
    offsetMs,
    isError: false,
    lifecycleType: LifecycleEventType.PageReload,
    url,
    summary: url ? `Page refreshed (${url})` : 'Page refreshed',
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
