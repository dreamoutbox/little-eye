#!/usr/bin/env bash
# Tests CREATE (INSERT) and READ (SELECT) replication across all ClickHouse nodes.
# When 2+ nodes exist, writes from both node-1 and node-2 to verify bidirectional replication.
#
# Usage:
#   ./scripts/subs/test/test_create_read.sh <node_count> <test_db> <test_table>
#
# Example:
#   ./scripts/subs/test/test_create_read.sh 3 ch_cluster_crud_test items

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=../../shared/run_compose.sh
source "${PROJECT_ROOT}/scripts/shared/run_compose.sh"
# shellcheck source=../../shared/run_node_query.sh
source "${PROJECT_ROOT}/scripts/shared/run_node_query.sh"
# shellcheck source=../../shared/validate_positive_int.sh
source "${PROJECT_ROOT}/scripts/shared/validate_positive_int.sh"
# shellcheck source=../../shared/assert_equals.sh
source "${PROJECT_ROOT}/scripts/shared/assert_equals.sh"
# shellcheck source=../../shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

load_env "${PROJECT_ROOT}"

node_count="${1:-}"
test_db="${2:-}"
test_table="${3:-}"

if [[ -z "${test_db}" ]] || [[ -z "${test_table}" ]]; then
  echo "Usage: $0 <node_count> <test_db> <test_table>" >&2
  exit 1
fi

validate_positive_int "${node_count}" "node_count"

second_writer="1"
if ((node_count >= 2)); then
  second_writer="2"
fi

log_info "[CREATE/READ] Inserting row 1 on clickhouse-node-1 and row 2 on clickhouse-node-${second_writer}..."
run_node_query "${PROJECT_ROOT}" 1 \
  "INSERT INTO ${test_db}.${test_table} (id, name, quantity) VALUES (1, 'alpha', 10)"
run_node_query "${PROJECT_ROOT}" "${second_writer}" \
  "INSERT INTO ${test_db}.${test_table} (id, name, quantity) VALUES (2, 'beta', 20)"

expected_rows=$'1\talpha\t10\n2\tbeta\t20'

for ((i = 1; i <= node_count; i++)); do
  run_node_query "${PROJECT_ROOT}" "${i}" "SYSTEM SYNC REPLICA ${test_db}.${test_table}"
  actual_rows="$(run_node_query "${PROJECT_ROOT}" "${i}" \
    "SELECT id, name, quantity FROM ${test_db}.${test_table} ORDER BY id")"
  assert_equals "${expected_rows}" "${actual_rows}" "CREATE/READ verified on clickhouse-node-${i}"
done
