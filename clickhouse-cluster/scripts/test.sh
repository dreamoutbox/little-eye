#!/usr/bin/env bash
# Runs an end-to-end CRUD and cross-node replication test against the running ClickHouse cluster.
# Creates an isolated test database, verifies CREATE, READ, UPDATE, and DELETE across every node,
# and cleans up automatically on exit unless --keep is specified.
#
# Usage:
#   ./scripts/test.sh [--keep] [--db <database_name>]
#
# Examples:
#   ./scripts/test.sh
#   ./scripts/test.sh --keep
#   ./scripts/test.sh --db my_crud_check

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=./shared/get_node_count.sh
source "${PROJECT_ROOT}/scripts/shared/get_node_count.sh"
# shellcheck source=./shared/validate_positive_int.sh
source "${PROJECT_ROOT}/scripts/shared/validate_positive_int.sh"
# shellcheck source=./shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

load_env "${PROJECT_ROOT}"

readonly DEFAULT_TEST_DB="ch_cluster_crud_test"
readonly TEST_TABLE="items"

test_db="${DEFAULT_TEST_DB}"
keep_schema="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --keep)
      keep_schema="true"
      shift
      ;;
    --db)
      test_db="${2:-}"
      shift 2
      ;;
    -h|--help)
      echo "Usage: $0 [--keep] [--db <database_name>]"
      exit 0
      ;;
    *)
      echo "Error: Unknown argument '$1'. Usage: $0 [--keep] [--db <database_name>]" >&2
      exit 1
      ;;
  esac
done

if [[ ! "${test_db}" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ ]]; then
  echo "Error: --db must be a valid SQL identifier, got '${test_db}'." >&2
  exit 1
fi

node_count="$(get_node_count "${PROJECT_ROOT}")"
validate_positive_int "${node_count}" "current node count"

cleanup_on_exit() {
  local exit_code=$?
  if [[ "${keep_schema}" == "false" ]]; then
    "${PROJECT_ROOT}/scripts/subs/test/cleanup_test_schema.sh" "${test_db}" || true
  else
    log_info "Keeping test database '${test_db}' (--keep specified)."
  fi
  exit "${exit_code}"
}

trap cleanup_on_exit EXIT

log_info "Running CRUD replication test on cluster '${CLUSTER_NAME}' (${node_count} replica(s))..."
"${PROJECT_ROOT}/scripts/subs/test/setup_test_schema.sh" "${node_count}" "${test_db}" "${TEST_TABLE}"
"${PROJECT_ROOT}/scripts/subs/test/test_create_read.sh" "${node_count}" "${test_db}" "${TEST_TABLE}"
"${PROJECT_ROOT}/scripts/subs/test/test_update.sh" "${node_count}" "${test_db}" "${TEST_TABLE}"
"${PROJECT_ROOT}/scripts/subs/test/test_delete.sh" "${node_count}" "${test_db}" "${TEST_TABLE}"

log_info "All CRUD replication checks passed across ${node_count} node(s)."
