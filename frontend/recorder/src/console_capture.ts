import { record } from 'rrweb';
import {
  MAX_CONSOLE_ARGS,
  MAX_SERIALIZED_ARG_LENGTH,
  MAX_SERIALIZE_DEPTH,
} from './constants';
import type { ConsoleEventPayload } from './console_event_payload';
import { ConsoleLevel } from './enums/console_level';
import { CustomEventTag } from './enums/custom_event_tag';

type ConsoleMethod = (...args: unknown[]) => void;
type CustomConsoleEmitter = (tag: CustomEventTag, payload: ConsoleEventPayload) => void;

/**
 * Intercepts browser `console` methods (`log`, `info`, `warn`, `error`, `debug`)
 * and forwards safely serialized entries into rrweb's custom event timeline.
 *
 * @example
 * ```ts
 * const capture = new ConsoleCapture((tag, payload) => record.addCustomEvent(tag, payload));
 * capture.install();
 * console.warn('something happened');
 * capture.uninstall();
 * ```
 */
export class ConsoleCapture {
  private readonly emitCustomEvent: CustomConsoleEmitter;
  private readonly originals = new Map<ConsoleLevel, ConsoleMethod>();
  private installed = false;

  /**
   * Creates a `ConsoleCapture` instance.
   *
   * @param emitCustomEvent - Optional callback invoked with captured console events; defaults to `rrweb.record.addCustomEvent`.
   */
  public constructor(emitCustomEvent?: CustomConsoleEmitter) {
    this.emitCustomEvent = emitCustomEvent ?? defaultConsoleEmitter;
  }

  /**
   * Patches `console.log`, `info`, `warn`, `error`, and `debug` while preserving original output.
   */
  public install(): void {
    if (this.installed || typeof console === 'undefined') {
      return;
    }

    for (const level of Object.values(ConsoleLevel)) {
      const original = console[level];
      if (typeof original !== 'function') {
        continue;
      }
      this.originals.set(level, original);
      console[level] = (...args: unknown[]) => {
        this.emitEntry(level, args);
        original.apply(console, args);
      };
    }

    this.installed = true;
  }

  /**
   * Restores all patched `console` methods back to their original implementations.
   */
  public uninstall(): void {
    if (!this.installed || typeof console === 'undefined') {
      return;
    }

    for (const [level, original] of this.originals.entries()) {
      console[level] = original;
    }
    this.originals.clear();
    this.installed = false;
  }

  private emitEntry(level: ConsoleLevel, args: unknown[]): void {
    try {
      const serialized = args
        .slice(0, MAX_CONSOLE_ARGS)
        .map((arg) => serializeValue(arg, 0, new WeakSet<object>()));

      this.emitCustomEvent(CustomEventTag.Console, {
        level,
        args: serialized,
        timestamp: Date.now(),
      });
    } catch {
      // Never let telemetry serialization errors interfere with host console calls.
    }
  }
}

function defaultConsoleEmitter(tag: CustomEventTag, payload: ConsoleEventPayload): void {
  try {
    record.addCustomEvent(tag, payload);
  } catch {
    // Ignore calls emitted while rrweb is not actively recording.
  }
}

function serializeValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (value === null || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : String(value);
  }
  if (typeof value === 'string') {
    return truncateString(value);
  }
  if (typeof value === 'undefined') {
    return '[undefined]';
  }
  if (typeof value === 'bigint') {
    return `${value.toString()}n`;
  }
  if (typeof value === 'symbol') {
    return value.toString();
  }
  if (typeof value === 'function') {
    return `[Function: ${value.name || 'anonymous'}]`;
  }
  if (value instanceof Error) {
    return serializeError(value);
  }
  if (depth >= MAX_SERIALIZE_DEPTH) {
    return '[MaxDepth]';
  }
  if (typeof value === 'object') {
    return serializeObject(value, depth, seen);
  }
  return String(value);
}

function serializeError(err: Error): Record<string, unknown> {
  return {
    name: err.name,
    message: truncateString(err.message),
    stack: err.stack ? truncateString(err.stack) : undefined,
  };
}

function serializeObject(
  value: object,
  depth: number,
  seen: WeakSet<object>,
): unknown {
  if (seen.has(value)) {
    return '[Circular]';
  }

  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value
        .slice(0, MAX_CONSOLE_ARGS)
        .map((item) => serializeValue(item, depth + 1, seen));
    }

    const recordValue = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    const keys = Object.keys(recordValue).slice(0, MAX_CONSOLE_ARGS);
    for (const key of keys) {
      result[key] = safeReadProperty(recordValue, key, depth, seen);
    }
    return result;
  } finally {
    // Remove after traversing so shared non-circular siblings remain readable.
    seen.delete(value);
  }
}

function safeReadProperty(
  obj: Record<string, unknown>,
  key: string,
  depth: number,
  seen: WeakSet<object>,
): unknown {
  try {
    return serializeValue(obj[key], depth + 1, seen);
  } catch {
    return '[Unserializable]';
  }
}

function truncateString(text: string): string {
  if (text.length <= MAX_SERIALIZED_ARG_LENGTH) {
    return text;
  }
  return `${text.slice(0, MAX_SERIALIZED_ARG_LENGTH)}...`;
}
