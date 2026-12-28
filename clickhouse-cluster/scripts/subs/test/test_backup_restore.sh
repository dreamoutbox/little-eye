#!/usr/bin/env bash
# Drops the test database to simulate data loss, restores it from the named S3 backup,
# and verifies every row is present across all active ClickHouse replicas.
#
# Usage:
#   ./scripts/subs/test/test_backup_restore.sh <node_count> <backup_name> <test_db> <test_table> [s3_override_args...]
#
# Example:
#   ./scripts/subs/test/test_backup_restore.sh 3 e2e-20261228 ch_cluster_e2e_test items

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
backup_name="${2:-}"
test_db="${3:-}"
test_table="${4:-}"

if [[ -z "${backup_name}" ]] || [[ -z "${test_db}" ]] || [[ -z "${test_table}" ]]; then
  echo "Usage: $0 <node_count> <backup_name> <test_db> <test_table> [s3_override_args...]" >&2
  exit 1
fi
shift 4

validate_positive_int "${node_count}" "node_count"

log_info "[RESTORE] Dropping '${test_db}' ON CLUSTER ${CLUSTER_NAME} to simulate data loss..."
run_node_query "${PROJECT_ROOT}" 1 \
  "DROP DATABASE IF EXISTS ${test_db} ON CLUSTER ${CLUSTER_NAME} SYNC"

db_count="$(run_node_query "${PROJECT_ROOT}" 1 \
  "SELECT count() FROM system.databases WHERE name = '${test_db}'")"
assert_equals "0" "${db_count}" "Database '${test_db}' removed before restore"

log_info "[RESTORE] Loading backup '${backup_name}' into '${test_db}'..."
"${PROJECT_ROOT}/scripts/backup.sh" load "${backup_name}" --db "${test_db}" "$@"

expected_rows=$'1\talpha-updated\t99\n3\tgamma\t30\n4\tdelta\t40'
for ((i = 1; i <= node_count; i++)); do
  run_node_query "${PROJECT_ROOT}" "${i}" "SYSTEM SYNC REPLICA ${test_db}.${test_table}"
  actual_rows="$(run_node_query "${PROJECT_ROOT}" "${i}" \
    "SELECT id, name, quantity FROM ${test_db}.${test_table} ORDER BY id")"
  assert_equals "${expected_rows}" "${actual_rows}" \
    "Restored data verified on clickhouse-node-${i}"
done
