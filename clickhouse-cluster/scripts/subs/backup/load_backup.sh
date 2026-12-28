#!/usr/bin/env bash
# Downloads and restores a ClickHouse backup from the resolved S3 target onto the cluster.
# Expects S3_EFFECTIVE_* and S3_CLICKHOUSE_ENDPOINT to be exported by resolve_s3_config.
#
# Usage:
#   ./scripts/subs/backup/load_backup.sh <backup_name> <scope_type> <scope_target> <as_db> <allow_non_empty> <drop_existing>
#
# Example:
#   ./scripts/subs/backup/load_backup.sh snap-20261228 db analytics "" false true

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=../../shared/run_compose.sh
source "${PROJECT_ROOT}/scripts/shared/run_compose.sh"
# shellcheck source=../../shared/run_node_query.sh
source "${PROJECT_ROOT}/scripts/shared/run_node_query.sh"
# shellcheck source=../../shared/validate_backup_name.sh
source "${PROJECT_ROOT}/scripts/shared/validate_backup_name.sh"
# shellcheck source=../../shared/validate_sql_identifier.sh
source "${PROJECT_ROOT}/scripts/shared/validate_sql_identifier.sh"
# shellcheck source=../../shared/validate_table_ref.sh
source "${PROJECT_ROOT}/scripts/shared/validate_table_ref.sh"
# shellcheck source=../../shared/sql_escape_literal.sh
source "${PROJECT_ROOT}/scripts/shared/sql_escape_literal.sh"
# shellcheck source=../../shared/build_s3_backup_url.sh
source "${PROJECT_ROOT}/scripts/shared/build_s3_backup_url.sh"
# shellcheck source=../../shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

load_env "${PROJECT_ROOT}"

backup_name="${1:-}"
scope_type="${2:-all}"
scope_target="${3:-}"
as_db="${4:-}"
allow_non_empty="${5:-false}"
drop_existing="${6:-false}"

validate_backup_name "${backup_name}"

if [[ -n "${as_db}" && "${scope_type}" != "db" ]]; then
  echo "Error: --as-db can only be used together with --db." >&2
  exit 1
fi

case "${scope_type}" in
  all)
    if [[ "${drop_existing}" == "true" ]]; then
      echo "Error: --drop-existing requires --db or --table (not allowed with --all)." >&2
      exit 1
    fi
    target_clause="ALL"
    ;;
  db)
    validate_sql_identifier "${scope_target}" "--db"
    effective_dest_db="${scope_target}"
    target_clause="DATABASE ${scope_target}"
    if [[ -n "${as_db}" ]]; then
      validate_sql_identifier "${as_db}" "--as-db"
      effective_dest_db="${as_db}"
      target_clause="DATABASE ${scope_target} AS ${as_db}"
    fi
    if [[ "${drop_existing}" == "true" ]]; then
      log_info "Dropping existing database '${effective_dest_db}' ON CLUSTER ${CLUSTER_NAME}..."
      run_node_query "${PROJECT_ROOT}" 1 \
        "DROP DATABASE IF EXISTS ${effective_dest_db} ON CLUSTER ${CLUSTER_NAME} SYNC"
    fi
    ;;
  table)
    validate_table_ref "${scope_target}"
    target_clause="TABLE ${scope_target}"
    if [[ "${drop_existing}" == "true" ]]; then
      log_info "Dropping existing table '${scope_target}' ON CLUSTER ${CLUSTER_NAME}..."
      run_node_query "${PROJECT_ROOT}" 1 \
        "DROP TABLE IF EXISTS ${scope_target} ON CLUSTER ${CLUSTER_NAME} SYNC"
    fi
    ;;
  *)
    echo "Error: Unsupported restore scope '${scope_type}'. Expected all, db, or table." >&2
    exit 1
    ;;
esac

backup_url="$(build_s3_backup_url \
  "${S3_CLICKHOUSE_ENDPOINT}" \
  "${S3_EFFECTIVE_BUCKET}" \
  "${S3_EFFECTIVE_PREFIX}" \
  "${backup_name}" \
  "${S3_EFFECTIVE_URL_STYLE}")"

escaped_url="$(sql_escape_literal "${backup_url}")"
escaped_key="$(sql_escape_literal "${S3_EFFECTIVE_ACCESS_KEY}")"
escaped_secret="$(sql_escape_literal "${S3_EFFECTIVE_SECRET_KEY}")"

restore_settings="allow_different_database_def = true"
if [[ "${allow_non_empty}" == "true" ]]; then
  restore_settings="${restore_settings}, allow_non_empty_tables = true"
fi

log_info "Loading backup '${backup_name}' (${scope_type}${scope_target:+: ${scope_target}}) from ${backup_url}..."

sql="RESTORE ${target_clause} ON CLUSTER ${CLUSTER_NAME} FROM S3('${escaped_url}', '${escaped_key}', '${escaped_secret}') SETTINGS ${restore_settings}"
run_node_query "${PROJECT_ROOT}" 1 "${sql}" "PrettyCompact"

log_info "Backup '${backup_name}' restored."
