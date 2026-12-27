#!/usr/bin/env bash
# Prepares a clean test database and ReplicatedMergeTree table across all cluster nodes.
# Also verifies that system.clusters matches the expected replica count.
#
# Usage:
#   ./scripts/subs/test/setup_test_schema.sh <node_count> <test_db> <test_table>
#
# Example:
#   ./scripts/subs/test/setup_test_schema.sh 3 ch_cluster_crud_test items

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

log_info "Verifying cluster registration for ${node_count} node(s)..."
registered_nodes="$(run_node_query "${PROJECT_ROOT}" 1 \
  "SELECT count() FROM system.clusters WHERE cluster = '${CLUSTER_NAME}'")"
assert_equals "${node_count}" "${registered_nodes}" "system.clusters lists ${node_count} replica(s)"

log_info "Creating isolated test schema ${test_db}.${test_table} ON CLUSTER ${CLUSTER_NAME}..."
run_node_query "${PROJECT_ROOT}" 1 \
  "DROP DATABASE IF EXISTS ${test_db} ON CLUSTER ${CLUSTER_NAME} SYNC"
run_node_query "${PROJECT_ROOT}" 1 \
  "CREATE DATABASE ${test_db} ON CLUSTER ${CLUSTER_NAME}"
run_node_query "${PROJECT_ROOT}" 1 \
  "CREATE TABLE ${test_db}.${test_table} ON CLUSTER ${CLUSTER_NAME} (
    id UInt64,
    name String,
    quantity UInt32
  ) ENGINE = ReplicatedMergeTree ORDER BY id"
