-- Replicated schema initialization for little_eye ClickHouse database on a cluster.
-- Uses the {cluster}, {shard}, and {replica} macros configured on ClickHouse cluster nodes.

CREATE DATABASE IF NOT EXISTS little_eye ON CLUSTER '{cluster}';

-- Raw trace events ingested from frontend recorders.
CREATE TABLE IF NOT EXISTS little_eye.trace_events ON CLUSTER '{cluster}'
(
    event_id UUID,
    session_id UUID,
    anon_id String,
    user_id Nullable(String),
    ip_address String,
    event_type LowCardinality(String),
    seq UInt64,
    timestamp DateTime64(3, 'UTC'),
    payload String,
    is_error UInt8
)
ENGINE = ReplicatedMergeTree('/clickhouse/tables/{shard}/little_eye/trace_events', '{replica}')
PARTITION BY toYYYYMM(timestamp)
ORDER BY (session_id, timestamp, seq)
TTL toDateTime(timestamp) + INTERVAL 30 DAY;

-- Session metadata and summary counters; soft-deleted via deleted_at.
CREATE TABLE IF NOT EXISTS little_eye.sessions ON CLUSTER '{cluster}'
(
    session_id UUID,
    anon_id String,
    started_at DateTime64(3, 'UTC'),
    ended_at DateTime64(3, 'UTC'),
    user_agent String,
    url String,
    event_count UInt64,
    error_count UInt64,
    deleted_at Nullable(DateTime64(3, 'UTC')),
    user_id Nullable(String),
    ip_address String,
    updated_at DateTime64(3, 'UTC')
)
ENGINE = ReplicatedMergeTree('/clickhouse/tables/{shard}/little_eye/sessions', '{replica}')
ORDER BY (session_id, updated_at);

-- Anonymous-to-authenticated user alias mapping; latest updated_at wins on merge.
CREATE TABLE IF NOT EXISTS little_eye.identities ON CLUSTER '{cluster}'
(
    anon_id String,
    user_id String,
    updated_at DateTime64(3, 'UTC')
)
ENGINE = ReplicatedReplacingMergeTree('/clickhouse/tables/{shard}/little_eye/identities', '{replica}', updated_at)
ORDER BY anon_id;
