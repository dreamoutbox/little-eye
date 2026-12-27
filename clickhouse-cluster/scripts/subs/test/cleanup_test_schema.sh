#!/usr/bin/env bash
# Drops the temporary CRUD test database synchronously across all cluster nodes.
#
# Usage:
#   ./scripts/subs/test/cleanup_test_schema.sh <test_db>
#
# Example:
#   ./scripts/subs/test/cleanup_test_schema.sh ch_cluster_crud_test

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=../../shared/run_compose.sh
source "${PROJECT_ROOT}/scripts/shared/run_compose.sh"
# shellcheck source=../../shared/run_node_query.sh
source "${PROJECT_ROOT}/scripts/shared/run_node_query.sh"
# shellcheck source=../../shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

load_env "${PROJECT_ROOT}"

test_db="${1:-}"
if [[ -z "${test_db}" ]]; then
  echo "Usage: $0 <test_db>" >&2
  exit 1
fi

log_info "Cleaning up test database '${test_db}' ON CLUSTER ${CLUSTER_NAME}..."
run_node_query "${PROJECT_ROOT}" 1 \
  "DROP DATABASE IF EXISTS ${test_db} ON CLUSTER ${CLUSTER_NAME} SYNC"
