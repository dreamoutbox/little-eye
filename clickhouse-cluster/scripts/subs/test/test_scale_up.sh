#!/usr/bin/env bash
# Scales out the ClickHouse cluster, verifies cluster membership, joins new replica(s)
# to the test table, confirms existing data replicates to them, and verifies writes from
# the newest replica propagate to every node.
#
# Usage:
#   ./scripts/subs/test/test_scale_up.sh <initial_count> <scale_by> <test_db> <test_table>
#
# Example:
#   ./scripts/subs/test/test_scale_up.sh 3 1 ch_cluster_e2e_test items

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

initial_count="${1:-}"
scale_by="${2:-}"
test_db="${3:-}"
test_table="${4:-}"

if [[ -z "${test_db}" ]] || [[ -z "${test_table}" ]]; then
  echo "Usage: $0 <initial_count> <scale_by> <test_db> <test_table>" >&2
  exit 1
fi

validate_positive_int "${initial_count}" "initial_count"
validate_positive_int "${scale_by}" "scale_by"

target_count=$((initial_count + scale_by))

log_info "[SCALE-UP] Scaling cluster from ${initial_count} to ${target_count} node(s)..."
"${PROJECT_ROOT}/scripts/scale-out.sh" "${scale_by}"

registered_nodes="$(run_node_query "${PROJECT_ROOT}" 1 \
  "SELECT count() FROM system.clusters WHERE cluster = '${CLUSTER_NAME}'")"
assert_equals "${target_count}" "${registered_nodes}" "system.clusters lists ${target_count} replica(s) after scale-up"

expected_before_write=$'1\talpha-updated\t99'
for ((i = initial_count + 1; i <= target_count; i++)); do
  log_info "[SCALE-UP] Joining clickhouse-node-${i} to ${test_db}.${test_table}..."
  run_node_query "${PROJECT_ROOT}" "${i}" "CREATE DATABASE IF NOT EXISTS ${test_db}"
  run_node_query "${PROJECT_ROOT}" "${i}" \
    "CREATE TABLE IF NOT EXISTS ${test_db}.${test_table} (
      id UInt64,
      name String,
      quantity UInt32
    ) ENGINE = ReplicatedMergeTree ORDER BY id"
  run_node_query "${PROJECT_ROOT}" "${i}" "SYSTEM SYNC REPLICA ${test_db}.${test_table}"

  synced_rows="$(run_node_query "${PROJECT_ROOT}" "${i}" \
    "SELECT id, name, quantity FROM ${test_db}.${test_table} ORDER BY id")"
  assert_equals "${expected_before_write}" "${synced_rows}" \
    "Existing data replicated to new clickhouse-node-${i}"
done

log_info "[SCALE-UP] Inserting row 3 on newly added clickhouse-node-${target_count}..."
run_node_query "${PROJECT_ROOT}" "${target_count}" \
  "INSERT INTO ${test_db}.${test_table} (id, name, quantity) VALUES (3, 'gamma', 30)"

expected_after_write=$'1\talpha-updated\t99\n3\tgamma\t30'
for ((i = 1; i <= target_count; i++)); do
  run_node_query "${PROJECT_ROOT}" "${i}" "SYSTEM SYNC REPLICA ${test_db}.${test_table}"
  actual_rows="$(run_node_query "${PROJECT_ROOT}" "${i}" \
    "SELECT id, name, quantity FROM ${test_db}.${test_table} ORDER BY id")"
  assert_equals "${expected_after_write}" "${actual_rows}" \
    "Scale-up write replicated to clickhouse-node-${i}"
done
