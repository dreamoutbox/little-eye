# little-eye

User trace recording and session replay system built with Rust, Kafka, ClickHouse, and React (`rrweb`).

## Architecture

```text
Frontend recorder (rrweb)
  -> HTTP POST /v1/trace
ingest-server (axum)
  -> Kafka topic: trace-events (keyed by session_id)
trace-consumer
  -> Bulk insert into ClickHouse (trace_events, sessions, identities)
api-server (axum)
  -> REST API (X-API-Key authenticated)
React dashboard (rrweb-player)
```

## Workspace Layout

- `crates/trace-core`: Shared event schemas, identity models, and Kafka topic constants.
- `crates/ingest-server`: HTTP ingestion service accepting trace batches and producing to Kafka.
- `crates/trace-consumer`: Kafka consumer batch-inserting trace events and identity aliases into ClickHouse.
- `crates/api-server`: Authenticated query API serving session lists, event streams, and summary stats.

## Quickstart

Build the Rust workspace:

```bash
cargo build --workspace
```

Run tests and linter:

```bash
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
```
