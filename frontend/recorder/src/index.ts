import { TraceRecorder } from './trace_recorder';
import type { RecorderConfig } from './recorder_config';

/**
 * Convenience top-level factory equivalent to `TraceRecorder.init(config)`.
 *
 * @param config - Recorder configuration including ingest endpoint and capture options.
 * @returns Configured `TraceRecorder` ready for `.start()`.
 * @example
 * ```ts
 * import { init } from '@little-eye/recorder';
 *
 * const recorder = init({ endpoint: 'http://localhost:3001' }).start();
 * ```
 */
export function init(config: RecorderConfig): TraceRecorder {
  return TraceRecorder.init(config);
}

export { TraceRecorder } from './trace_recorder';
export { BatchTransport } from './batch_transport';
export { ConsoleCapture } from './console_capture';
export { NetworkCapture } from './network_capture';
export { IdentityStorage } from './identity_storage';
export { classifyRrwebEvent } from './event_classifier';
export { consumePageReloadDetection } from './page_reload_detector';

export { TraceEventKind } from './enums/trace_event_kind';
export { CustomEventTag } from './enums/custom_event_tag';
export { ConsoleLevel } from './enums/console_level';
export { LifecycleEventType } from './enums/lifecycle_event_type';
export { NetworkTransport } from './enums/network_transport';

export type { RecorderConfig } from './recorder_config';
export type { WireTraceEvent } from './wire_trace_event';
export type { IngestBatchPayload } from './ingest_batch_payload';
export type { IdentifyPayload } from './identify_payload';
export type { ConsoleEventPayload } from './console_event_payload';
export type { LifecycleEventPayload } from './lifecycle_event_payload';
export type { NetworkEventPayload } from './network_event_payload';
