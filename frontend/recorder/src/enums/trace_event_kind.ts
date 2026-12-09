/**
 * Canonical trace event categories matching the backend `trace_core::TraceEvent` serde tags.
 */
export enum TraceEventKind {
  Snapshot = 'snapshot',
  Mutation = 'mutation',
  Input = 'input',
  Console = 'console',
  Network = 'network',
  Lifecycle = 'lifecycle',
}
