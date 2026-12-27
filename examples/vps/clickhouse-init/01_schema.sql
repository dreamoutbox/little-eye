-- Schema initialization for little_eye ClickHouse database.

CREATE DATABASE IF NOT EXISTS little_eye;

-- Raw trace events ingested from frontend recorders.
CREATE TABLE IF NOT EXISTS little_eye.trace_events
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
ENGINE = MergeTree()
PARTITION BY toYYYYMM(timestamp)
ORDER BY (session_id, timestamp, seq)
TTL toDateTime(timestamp) + INTERVAL 30 DAY;

-- Session metadata and summary counters; soft-deleted via deleted_at.
CREATE TABLE IF NOT EXISTS little_eye.sessions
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
ENGINE = MergeTree()
ORDER BY (session_id, updated_at);

-- Anonymous-to-authenticated user alias mapping; latest updated_at wins on merge.
CREATE TABLE IF NOT EXISTS little_eye.identities
(
    anon_id String,
    user_id String,
    updated_at DateTime64(3, 'UTC')
)
ENGINE = ReplacingMergeTree(updated_at)
ORDER BY anon_id;
