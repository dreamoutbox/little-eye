package controller

import (
	"fmt"
	"regexp"

	littleeyeiov1alpha1 "github.com/dreamoutbox/little-eye/operator/api/v1alpha1"
)

var (
	validDatabasePattern = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)
	validClusterPattern  = regexp.MustCompile(`^(\{cluster\}|[A-Za-z0-9_-]+)$`)
)

// applySchemaScript is mounted as an executable script inside the ClickHouse init Job container.
// It waits until ClickHouse responds over HTTP and applies each DDL statement idempotently.
const applySchemaScript = `#!/bin/sh
# Applies Little Eye ClickHouse DDL files over HTTP using CLICKHOUSE_URL.
#
# Example:
#   CLICKHOUSE_URL=http://clickhouse:8123 CLICKHOUSE_USER=default /scripts/apply_schema.sh

set -eu

MAX_ATTEMPTS=30
SLEEP_SECONDS=2

run_query_file() {
  sql_file="$1"
  if [ -n "${CLICKHOUSE_PASSWORD:-}" ]; then
    curl -fsS -X POST "${CLICKHOUSE_URL}/" \
      -H "X-ClickHouse-User: ${CLICKHOUSE_USER:-default}" \
      -H "X-ClickHouse-Key: ${CLICKHOUSE_PASSWORD}" \
      --data-binary "@${sql_file}"
  else
    curl -fsS -X POST "${CLICKHOUSE_URL}/" \
      -H "X-ClickHouse-User: ${CLICKHOUSE_USER:-default}" \
      --data-binary "@${sql_file}"
  fi
}

ping_clickhouse() {
  if [ -n "${CLICKHOUSE_PASSWORD:-}" ]; then
    curl -fsS -X POST "${CLICKHOUSE_URL}/" \
      -H "X-ClickHouse-User: ${CLICKHOUSE_USER:-default}" \
      -H "X-ClickHouse-Key: ${CLICKHOUSE_PASSWORD}" \
      --data-binary "SELECT 1" >/dev/null
  else
    curl -fsS -X POST "${CLICKHOUSE_URL}/" \
      -H "X-ClickHouse-User: ${CLICKHOUSE_USER:-default}" \
      --data-binary "SELECT 1" >/dev/null
  fi
}

attempt=1
while ! ping_clickhouse; do
  if [ "${attempt}" -ge "${MAX_ATTEMPTS}" ]; then
    echo "ClickHouse at ${CLICKHOUSE_URL} not ready after ${MAX_ATTEMPTS} attempts" >&2
    exit 1
  fi
  echo "Waiting for ClickHouse at ${CLICKHOUSE_URL} (${attempt}/${MAX_ATTEMPTS})..."
  sleep "${SLEEP_SECONDS}"
  attempt=$((attempt + 1))
done

for sql_file in /sql/01_database.sql /sql/02_trace_events.sql /sql/03_sessions.sql /sql/04_identities.sql; do
  echo "Applying ${sql_file}..."
  run_query_file "${sql_file}"
done

echo "ClickHouse schema initialization complete."
`

// buildClickHouseSchemaFiles constructs ConfigMap data entries containing the schema DDL files
// and executable apply_schema.sh runner for either SingleNode or Cluster mode.
//
// Parameters:
//   - spec: ClickHouseSpec specifying database, schemaMode, and optional clusterName.
//
// Example:
//
//	files, err := buildClickHouseSchemaFiles(le.Spec.ClickHouse)
func buildClickHouseSchemaFiles(spec littleeyeiov1alpha1.ClickHouseSpec) (map[string]string, error) {
	database := resolveString(spec.Database, defaultCHDatabase)
	if !validDatabasePattern.MatchString(database) {
		return nil, fmt.Errorf("invalid clickhouse database name %q: must match %s", database, validDatabasePattern.String())
	}

	mode := spec.SchemaMode
	if mode == "" {
		mode = littleeyeiov1alpha1.SchemaModeSingleNode
	}

	switch mode {
	case littleeyeiov1alpha1.SchemaModeSingleNode:
		return singleNodeSchemaFiles(database), nil
	case littleeyeiov1alpha1.SchemaModeCluster:
		clusterName := resolveString(spec.ClusterName, "{cluster}")
		if !validClusterPattern.MatchString(clusterName) {
			return nil, fmt.Errorf("invalid clickhouse cluster name %q: must match %s", clusterName, validClusterPattern.String())
		}
		return clusterSchemaFiles(database, clusterName), nil
	default:
		return nil, fmt.Errorf("unsupported clickhouse schema mode %q", mode)
	}
}

func singleNodeSchemaFiles(database string) map[string]string {
	return map[string]string{
		"apply_schema.sh": applySchemaScript,
		"01_database.sql": fmt.Sprintf("CREATE DATABASE IF NOT EXISTS %s;\n", database),
		"02_trace_events.sql": fmt.Sprintf(`CREATE TABLE IF NOT EXISTS %s.trace_events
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
`, database),
		"03_sessions.sql": fmt.Sprintf(`CREATE TABLE IF NOT EXISTS %s.sessions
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
`, database),
		"04_identities.sql": fmt.Sprintf(`CREATE TABLE IF NOT EXISTS %s.identities
(
    anon_id String,
    user_id String,
    updated_at DateTime64(3, 'UTC')
)
ENGINE = ReplacingMergeTree(updated_at)
ORDER BY anon_id;
`, database),
	}
}

func clusterSchemaFiles(database string, clusterName string) map[string]string {
	return map[string]string{
		"apply_schema.sh": applySchemaScript,
		"01_database.sql": fmt.Sprintf("CREATE DATABASE IF NOT EXISTS %s ON CLUSTER '%s';\n", database, clusterName),
		"02_trace_events.sql": fmt.Sprintf(`CREATE TABLE IF NOT EXISTS %s.trace_events ON CLUSTER '%s'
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
ENGINE = ReplicatedMergeTree('/clickhouse/tables/{shard}/%s/trace_events', '{replica}')
PARTITION BY toYYYYMM(timestamp)
ORDER BY (session_id, timestamp, seq)
TTL toDateTime(timestamp) + INTERVAL 30 DAY;
`, database, clusterName, database),
		"03_sessions.sql": fmt.Sprintf(`CREATE TABLE IF NOT EXISTS %s.sessions ON CLUSTER '%s'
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
ENGINE = ReplicatedMergeTree('/clickhouse/tables/{shard}/%s/sessions', '{replica}')
ORDER BY (session_id, updated_at);
`, database, clusterName, database),
		"04_identities.sql": fmt.Sprintf(`CREATE TABLE IF NOT EXISTS %s.identities ON CLUSTER '%s'
(
    anon_id String,
    user_id String,
    updated_at DateTime64(3, 'UTC')
)
ENGINE = ReplicatedReplacingMergeTree('/clickhouse/tables/{shard}/%s/identities', '{replica}', updated_at)
ORDER BY anon_id;
`, database, clusterName, database),
	}
}
