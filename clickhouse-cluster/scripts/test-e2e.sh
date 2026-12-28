#!/usr/bin/env bash
# Runs the full end-to-end ClickHouse cluster verification pipeline:
#   1. CRUD + replication test across all initial nodes
#   2. Scale up (+N nodes) and verify replication to/from newly added nodes
#   3. Scale down back to initial node count and verify live replication
#   4. Save database backup to S3 (defaults to local RustFS)
#   5. List backups in S3 and verify the new backup is present
#   6. Drop database, restore from S3 backup, and verify data on every node
#
# Cleans up the temporary test database and restores initial node count on exit
# unless --keep is specified.
#
# Usage:
#   ./scripts/test-e2e.sh [options]
#
# Examples:
#   ./scripts/test-e2e.sh
#   ./scripts/test-e2e.sh --scale-by 2
#   ./scripts/test-e2e.sh --keep --db my_e2e_db --backup-name my-e2e-snap
#   ./scripts/test-e2e.sh --endpoint https://s3.example.com --bucket ch-backups \
#     --access-key AKIA... --secret-key ...

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=./shared/get_node_count.sh
source "${PROJECT_ROOT}/scripts/shared/get_node_count.sh"
# shellcheck source=./shared/validate_positive_int.sh
source "${PROJECT_ROOT}/scripts/shared/validate_positive_int.sh"
# shellcheck source=./shared/validate_sql_identifier.sh
source "${PROJECT_ROOT}/scripts/shared/validate_sql_identifier.sh"
# shellcheck source=./shared/validate_backup_name.sh
source "${PROJECT_ROOT}/scripts/shared/validate_backup_name.sh"
# shellcheck source=./shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

load_env "${PROJECT_ROOT}"

readonly DEFAULT_E2E_DB="ch_cluster_e2e_test"
readonly TEST_TABLE="items"

test_db="${DEFAULT_E2E_DB}"
backup_name="e2e-$(date -u +%Y%m%dT%H%M%SZ)"
scale_by="1"
keep_schema="false"
s3_args=()

print_usage() {
  cat <<EOF
Usage: $0 [options]

Options:
  --db <database_name>    Isolated test database name (default: ${DEFAULT_E2E_DB})
  --backup-name <name>    Backup name to save/list/restore (default: e2e-<UTC timestamp>)
  --scale-by <N>          Number of nodes to add during scale-up (default: 1)
  --keep                  Keep the test database after the test finishes

Optional S3 overrides (forwarded to backup.sh; defaults to local compose RustFS):
  --endpoint <url>
  --bucket <name>
  --prefix <path>
  --region <region>
  --access-key <key>
  --secret-key <secret>
  --url-style <path|virtual>
  -h, --help              Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --db)
      test_db="${2:-}"
      shift 2
      ;;
    --backup-name)
      backup_name="${2:-}"
      shift 2
      ;;
    --scale-by)
      scale_by="${2:-}"
      shift 2
      ;;
    --keep)
      keep_schema="true"
      shift
      ;;
    --endpoint|--bucket|--prefix|--region|--access-key|--secret-key|--url-style)
      s3_args+=("$1" "${2:-}")
      shift 2
      ;;
    -h|--help)
      print_usage
      exit 0
      ;;
    *)
      echo "Error: Unknown argument '$1'." >&2
      print_usage >&2
      exit 1
      ;;
  esac
done

validate_sql_identifier "${test_db}" "--db"
validate_backup_name "${backup_name}"
validate_positive_int "${scale_by}" "--scale-by"

initial_count="$(get_node_count "${PROJECT_ROOT}")"
validate_positive_int "${initial_count}" "initial node count"
scaled_count=$((initial_count + scale_by))

cleanup_on_exit() {
  local exit_code=$?
  local current_count
  current_count="$(get_node_count "${PROJECT_ROOT}")"

  if [[ "${current_count}" =~ ^[0-9]+$ ]] && ((current_count > initial_count)); then
    log_info "Restoring cluster size from ${current_count} back to ${initial_count} node(s)..."
    "${PROJECT_ROOT}/scripts/scale-down.sh" --to "${initial_count}" --purge-volumes || true
  fi

  if [[ "${keep_schema}" == "false" ]]; then
    "${PROJECT_ROOT}/scripts/subs/test/cleanup_test_schema.sh" "${test_db}" || true
  else
    log_info "Keeping test database '${test_db}' (--keep specified)."
  fi

  exit "${exit_code}"
}

trap cleanup_on_exit EXIT

log_info "=== Starting E2E cluster test (CRUD -> scale-up -> scale-down -> backup -> list -> restore) ==="
log_info "Cluster: ${CLUSTER_NAME} | Initial nodes: ${initial_count} | Scale target: ${scaled_count} | DB: ${test_db} | Backup: ${backup_name}"

log_info "Step 1/6: CRUD + replication test..."
"${PROJECT_ROOT}/scripts/test.sh" --keep --db "${test_db}"

log_info "Step 2/6: Scale up (${initial_count} -> ${scaled_count})..."
"${PROJECT_ROOT}/scripts/subs/test/test_scale_up.sh" "${initial_count}" "${scale_by}" "${test_db}" "${TEST_TABLE}"

log_info "Step 3/6: Scale down (${scaled_count} -> ${initial_count})..."
"${PROJECT_ROOT}/scripts/subs/test/test_scale_down.sh" "${scaled_count}" "${initial_count}" "${test_db}" "${TEST_TABLE}"

log_info "Step 4/6: Save backup '${backup_name}'..."
"${PROJECT_ROOT}/scripts/subs/test/test_backup_save.sh" "${backup_name}" "${test_db}" ${s3_args[@]+"${s3_args[@]}"}

log_info "Step 5/6: List backups and verify '${backup_name}'..."
"${PROJECT_ROOT}/scripts/subs/test/test_backup_list.sh" "${backup_name}" ${s3_args[@]+"${s3_args[@]}"}

log_info "Step 6/6: Drop database and restore from '${backup_name}'..."
"${PROJECT_ROOT}/scripts/subs/test/test_backup_restore.sh" "${initial_count}" "${backup_name}" "${test_db}" "${TEST_TABLE}" ${s3_args[@]+"${s3_args[@]}"}

log_info "=== All 6 E2E stages passed (CRUD -> scale-up -> scale-down -> backup -> list -> restore). ==="
