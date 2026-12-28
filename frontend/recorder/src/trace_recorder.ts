import { record, type eventWithTime, type recordOptions } from 'rrweb';
import { BatchTransport } from './batch_transport';
import { ConsoleCapture } from './console_capture';
import { DEFAULT_FLUSH_INTERVAL_MS, DEFAULT_MAX_BATCH_SIZE } from './constants';
import { CustomEventTag } from './enums/custom_event_tag';
import { LifecycleEventType } from './enums/lifecycle_event_type';
import { classifyRrwebEvent } from './event_classifier';
import { IdentityStorage } from './identity_storage';
import type { IngestBatchPayload } from './ingest_batch_payload';
import type { LifecycleEventPayload } from './lifecycle_event_payload';
import { NetworkCapture } from './network_capture';
import { consumePageReloadDetection } from './page_reload_detector';
import type { RecorderConfig } from './recorder_config';
import type { WireTraceEvent } from './wire_trace_event';

type StopRecordingFn = () => void;

/**
 * Framework-agnostic session recorder wrapping `rrweb.record()`, console/network
 * instrumentation, identity persistence, and batched HTTP/Beacon delivery.
 *
 * @example
 * ```ts
 * const recorder = TraceRecorder.init({ endpoint: 'http://localhost:3001' }).start();
 * await recorder.identify('user-123');
 * recorder.stop();
 * ```
 */
export class TraceRecorder {
  private readonly config: RecorderConfig;
  private readonly flushIntervalMs: number;
  private readonly maxBatchSize: number;
  private readonly identity: IdentityStorage;
  private readonly transport: BatchTransport;
  private readonly consoleCapture: ConsoleCapture | null;
  private readonly networkCapture: NetworkCapture | null;

  private buffer: WireTraceEvent[] = [];
  private userId: string | null = null;
  private recording = false;
  private stopRrweb: StopRecordingFn | undefined;
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private visibilityListener: (() => void) | null = null;
  private unloadListener: (() => void) | null = null;

  /**
   * Creates a `TraceRecorder` instance from configuration. Prefer `TraceRecorder.init(config)`.
   *
   * @param config - Recorder configuration including ingest endpoint and capture options.
   */
  public constructor(config: RecorderConfig) {
    this.config = config;
    this.flushIntervalMs = normalizePositiveInt(
      config.flushIntervalMs,
      DEFAULT_FLUSH_INTERVAL_MS,
    );
    this.maxBatchSize = normalizePositiveInt(
      config.maxBatchSize,
      DEFAULT_MAX_BATCH_SIZE,
    );
    this.identity = new IdentityStorage();
    this.transport = new BatchTransport(config.endpoint);

    const emitCustom = (tag: CustomEventTag, payload: unknown): void => {
      this.emitCustomEvent(tag, payload);
    };

    this.consoleCapture =
      config.captureConsole === false ? null : new ConsoleCapture(emitCustom);
    this.networkCapture =
      config.captureNetwork === false
        ? null
        : new NetworkCapture(
            [this.transport.getTraceUrl(), this.transport.getIdentifyUrl()],
            emitCustom,
          );
  }

  /**
   * Factory helper creating a `TraceRecorder` instance.
   *
   * @param config - Recorder configuration including ingest endpoint and capture options.
   * @returns Configured `TraceRecorder` ready for `.start()`.
   * @example
   * ```ts
   * const recorder = TraceRecorder.init({ endpoint: 'http://localhost:3001' }).start();
   * ```
   */
  public static init(config: RecorderConfig): TraceRecorder {
    return new TraceRecorder(config);
  }

  /**
   * Starts `rrweb.record()`, installs console/network capture, starts the flush timer,
   * and registers page-hide/unload beacon flush listeners.
   *
   * @returns This `TraceRecorder` instance for fluent chaining.
   */
  public start(): this {
    if (this.recording) {
      return this;
    }

    this.recording = true;
    const rrwebOpts = {
      ...(this.config.rrwebOptions as recordOptions<eventWithTime> | undefined),
      emit: (event: eventWithTime) => {
        this.handleRrwebEvent(event);
      },
    };

    this.stopRrweb = record(rrwebOpts);
    this.emitReloadIfDetected();
    this.consoleCapture?.install();
    this.networkCapture?.install();
    this.startFlushTimer();
    this.attachLifecycleListeners();
    return this;
  }

  /**
   * Stops recording, uninstalls console/network patches, detaches listeners,
   * and flushes any remaining buffered events.
   */
  public stop(): void {
    if (!this.recording) {
      return;
    }

    this.recording = false;
    this.stopRrweb?.();
    this.stopRrweb = undefined;
    this.consoleCapture?.uninstall();
    this.networkCapture?.uninstall();
    this.detachLifecycleListeners();
    this.clearFlushTimer();
    void this.flush();
  }

  /**
   * Flushes all currently buffered trace events to `/v1/trace`.
   *
   * @param useBeacon - When `true`, prefers `navigator.sendBeacon` for reliable unload delivery.
   */
  public async flush(useBeacon = false): Promise<void> {
    if (this.buffer.length === 0) {
      return;
    }

    const events = this.buffer.splice(0, this.buffer.length);
    const payload: IngestBatchPayload = {
      session_id: this.identity.getSessionId(),
      anon_id: this.identity.getAnonId(),
      user_id: this.userId,
      url: readCurrentUrl(),
      user_agent: readUserAgent(),
      events,
    };

    try {
      await this.transport.sendBatch(payload, useBeacon);
    } catch {
      // Telemetry delivery must not throw unhandled rejections into the host application.
    }
  }

  /**
   * Associates future batches in this session with `userId` and immediately sends
   * an identity alias event linking `anon_id` to `userId` at `/v1/identify`.
   *
   * @param userId - Non-empty authenticated user identifier from the host application.
   */
  public async identify(userId: string): Promise<void> {
    const trimmed = userId.trim();
    if (!trimmed) {
      throw new Error('userId must not be empty');
    }

    this.userId = trimmed;
    try {
      await this.transport.sendIdentify({
        session_id: this.identity.getSessionId(),
        anon_id: this.identity.getAnonId(),
        user_id: trimmed,
        timestamp: Date.now(),
      });
    } catch {
      // Keep user_id cached in-memory even if the immediate /v1/identify request fails.
    }
  }

  /**
   * Returns the browser-scoped anonymous UUID persisted in `localStorage`.
   *
   * @returns Anonymous UUID string.
   */
  public getAnonId(): string {
    return this.identity.getAnonId();
  }

  /**
   * Returns the tab-scoped session UUID persisted in `sessionStorage`.
   *
   * @returns Session UUID string.
   */
  public getSessionId(): string {
    return this.identity.getSessionId();
  }

  private handleRrwebEvent(event: eventWithTime): void {
    const seq = this.identity.nextSeq();
    this.buffer.push(classifyRrwebEvent(event, seq));

    if (this.buffer.length >= this.maxBatchSize) {
      void this.flush();
    }
  }

  private emitReloadIfDetected(): void {
    if (!consumePageReloadDetection()) {
      return;
    }
    const payload: LifecycleEventPayload = {
      type: LifecycleEventType.PageReload,
      url: readCurrentUrl(),
      timestamp: Date.now(),
    };
    this.emitCustomEvent(CustomEventTag.Lifecycle, payload);
  }

  private emitCustomEvent(tag: CustomEventTag, payload: unknown): void {
    if (!this.recording) {
      return;
    }
    try {
      record.addCustomEvent(tag, payload);
    } catch {
      // Ignore if rrweb stopped concurrently.
    }
  }

  private startFlushTimer(): void {
    this.clearFlushTimer();
    this.flushTimer = setInterval(() => {
      void this.flush();
    }, this.flushIntervalMs);
  }

  private clearFlushTimer(): void {
    if (this.flushTimer !== null) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
  }

  private attachLifecycleListeners(): void {
    if (typeof document !== 'undefined') {
      this.visibilityListener = () => {
        if (document.visibilityState === 'hidden') {
          void this.flush(true);
        }
      };
      document.addEventListener('visibilitychange', this.visibilityListener);
    }

    if (typeof window !== 'undefined') {
      this.unloadListener = () => {
        void this.flush(true);
      };
      window.addEventListener('beforeunload', this.unloadListener);
    }
  }

  private detachLifecycleListeners(): void {
    if (typeof document !== 'undefined' && this.visibilityListener) {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }

    if (typeof window !== 'undefined' && this.unloadListener) {
      window.removeEventListener('beforeunload', this.unloadListener);
      this.unloadListener = null;
    }
  }
}

function normalizePositiveInt(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return Math.floor(value);
}

function readCurrentUrl(): string | null {
  if (typeof window === 'undefined' || !window.location) {
    return null;
  }
  return window.location.href || null;
}

function readUserAgent(): string | null {
  if (typeof navigator === 'undefined') {
    return null;
  }
  return navigator.userAgent || null;
}
