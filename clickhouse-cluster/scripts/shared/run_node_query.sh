#!/usr/bin/env bash
# Shared helper: runs a SQL query on a specific ClickHouse node container.
#
# Usage (sourced by cluster scripts):
#   source "${PROJECT_ROOT}/scripts/shared/run_compose.sh"
#   source "${PROJECT_ROOT}/scripts/shared/run_node_query.sh"
#   run_node_query "${PROJECT_ROOT}" 1 "SELECT 1"

# Executes a SQL query inside clickhouse-node-<index> via docker compose exec.
# Params:
#   $1 - project_root: path to the clickhouse-cluster directory
#   $2 - node_index: 1-based node number (e.g. 1 -> clickhouse-node-1)
#   $3 - query: SQL statement to execute
#   $4 - format (optional): ClickHouse output format (e.g. PrettyCompact)
run_node_query() {
  local project_root="${1:?project_root is required}"
  local node_index="${2:?node_index is required}"
  local query="${3:?query is required}"
  local format="${4:-}"

  local service_name="clickhouse-node-${node_index}"
  local client_args=(--user "${CLICKHOUSE_USER}")

  if [[ -n "${CLICKHOUSE_PASSWORD}" ]]; then
    client_args+=(--password "${CLICKHOUSE_PASSWORD}")
  fi

  if [[ -n "${format}" ]]; then
    client_args+=(--format "${format}")
  fi

  # Redirect stdin from /dev/null so clickhouse-client never waits for EOF on inline INSERT queries.
  run_compose "${project_root}" exec -T "${service_name}" \
    clickhouse-client "${client_args[@]}" --query "${query}" < /dev/null
}
