import { ConsoleLevel } from './enums/console_level';
import { CustomEventTag } from './enums/custom_event_tag';
import { NetworkTransport } from './enums/network_transport';
import { TraceEventKind } from './enums/trace_event_kind';
import type { RecorderConfig } from './recorder_config';
import { TraceRecorder } from './trace_recorder';

/**
 * Top-level `window.TraceRecorder.init(config)` entrypoint for the IIFE browser bundle.
 *
 * @param config - Recorder configuration including ingest endpoint and capture options.
 * @returns Configured `TraceRecorder` ready for `.start()`.
 * @example
 * ```html
 * <script src="recorder.global.js"></script>
 * <script>
 *   window.TraceRecorder.init({ endpoint: 'http://localhost:3001' }).start();
 * </script>
 * ```
 */
export function init(config: RecorderConfig): TraceRecorder {
  return TraceRecorder.init(config);
}

export { TraceRecorder, TraceEventKind, CustomEventTag, ConsoleLevel, NetworkTransport };
