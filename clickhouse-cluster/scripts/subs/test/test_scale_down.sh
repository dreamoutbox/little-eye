#!/usr/bin/env bash
# Scales the ClickHouse cluster back down to the target node count, cleans retired replica
# metadata in Keeper, and verifies data integrity plus live replication on remaining nodes.
#
# Usage:
#   ./scripts/subs/test/test_scale_down.sh <current_count> <target_count> <test_db> <test_table>
#
# Example:
#   ./scripts/subs/test/test_scale_down.sh 4 3 ch_cluster_e2e_test items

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

current_count="${1:-}"
target_count="${2:-}"
test_db="${3:-}"
test_table="${4:-}"

if [[ -z "${test_db}" ]] || [[ -z "${test_table}" ]]; then
  echo "Usage: $0 <current_count> <target_count> <test_db> <test_table>" >&2
  exit 1
fi

validate_positive_int "${current_count}" "current_count"
validate_positive_int "${target_count}" "target_count"

log_info "[SCALE-DOWN] Scaling cluster from ${current_count} down to ${target_count} node(s)..."
"${PROJECT_ROOT}/scripts/scale-down.sh" --to "${target_count}" --purge-volumes

for ((i = target_count + 1; i <= current_count; i++)); do
  log_info "[SCALE-DOWN] Dropping retired Keeper metadata for clickhouse-node-${i}..."
  run_node_query "${PROJECT_ROOT}" 1 \
    "SYSTEM DROP REPLICA 'clickhouse-node-${i}' FROM TABLE ${test_db}.${test_table}"
done

registered_nodes="$(run_node_query "${PROJECT_ROOT}" 1 \
  "SELECT count() FROM system.clusters WHERE cluster = '${CLUSTER_NAME}'")"
assert_equals "${target_count}" "${registered_nodes}" "system.clusters lists ${target_count} replica(s) after scale-down"

log_info "[SCALE-DOWN] Inserting row 4 on clickhouse-node-1 to verify post-scale-down replication..."
run_node_query "${PROJECT_ROOT}" 1 \
  "INSERT INTO ${test_db}.${test_table} (id, name, quantity) VALUES (4, 'delta', 40)"

expected_rows=$'1\talpha-updated\t99\n3\tgamma\t30\n4\tdelta\t40'
for ((i = 1; i <= target_count; i++)); do
  run_node_query "${PROJECT_ROOT}" "${i}" "SYSTEM SYNC REPLICA ${test_db}.${test_table}"
  actual_rows="$(run_node_query "${PROJECT_ROOT}" "${i}" \
    "SELECT id, name, quantity FROM ${test_db}.${test_table} ORDER BY id")"
  assert_equals "${expected_rows}" "${actual_rows}" \
    "Post-scale-down data verified on clickhouse-node-${i}"
done
