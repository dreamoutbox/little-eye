#!/usr/bin/env bash
# Executes a cluster-wide ClickHouse BACKUP and uploads it to the resolved S3 target.
# Expects S3_EFFECTIVE_* and S3_CLICKHOUSE_ENDPOINT to be exported by resolve_s3_config.
#
# Usage:
#   ./scripts/subs/backup/save_backup.sh <backup_name> <scope_type> [scope_target]
#
# Scope types:
#   all   - Back up all user databases (excludes system, INFORMATION_SCHEMA, information_schema)
#   db    - Back up a single database (scope_target = <database>)
#   table - Back up a single table (scope_target = <database>.<table>)
#
# Example:
#   ./scripts/subs/backup/save_backup.sh snap-20261228 db analytics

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

validate_backup_name "${backup_name}"

case "${scope_type}" in
  all)
    target_clause="ALL EXCEPT DATABASES system, INFORMATION_SCHEMA, information_schema"
    ;;
  db)
    validate_sql_identifier "${scope_target}" "--db"
    target_clause="DATABASE ${scope_target}"
    ;;
  table)
    validate_table_ref "${scope_target}"
    target_clause="TABLE ${scope_target}"
    ;;
  *)
    echo "Error: Unsupported backup scope '${scope_type}'. Expected all, db, or table." >&2
    exit 1
    ;;
esac

if [[ "${S3_IS_LOCAL_RUSTFS:-false}" == "true" ]]; then
  "${SCRIPT_DIR}/ensure_s3_bucket.sh"
fi

backup_url="$(build_s3_backup_url \
  "${S3_CLICKHOUSE_ENDPOINT}" \
  "${S3_EFFECTIVE_BUCKET}" \
  "${S3_EFFECTIVE_PREFIX}" \
  "${backup_name}" \
  "${S3_EFFECTIVE_URL_STYLE}")"

escaped_url="$(sql_escape_literal "${backup_url}")"
escaped_key="$(sql_escape_literal "${S3_EFFECTIVE_ACCESS_KEY}")"
escaped_secret="$(sql_escape_literal "${S3_EFFECTIVE_SECRET_KEY}")"

log_info "Saving backup '${backup_name}' (${scope_type}${scope_target:+: ${scope_target}}) to ${backup_url}..."

sql="BACKUP ${target_clause} ON CLUSTER ${CLUSTER_NAME} TO S3('${escaped_url}', '${escaped_key}', '${escaped_secret}')"
run_node_query "${PROJECT_ROOT}" 1 "${sql}" "PrettyCompact"

log_info "Backup '${backup_name}' completed."
