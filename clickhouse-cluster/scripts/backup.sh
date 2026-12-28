#!/usr/bin/env bash
# Saves, lists, and loads ClickHouse cluster backups using S3-compatible storage.
# Defaults to the local compose RustFS service when --endpoint (and S3_ENDPOINT) are not set,
# and supports uploading/downloading backups against any external S3-compatible endpoint.
#
# Usage:
#   ./scripts/backup.sh save [options]
#   ./scripts/backup.sh list [options]
#   ./scripts/backup.sh load <backup_name> [options]
#
# Examples:
#   # Save all user databases to local RustFS (auto-generated UTC name)
#   ./scripts/backup.sh save
#
#   # Save a specific database with a custom backup name to local RustFS
#   ./scripts/backup.sh save --name pre-migration --db demo
#
#   # List backups in local RustFS
#   ./scripts/backup.sh list
#
#   # Load (restore) a database backup from local RustFS, replacing existing data
#   ./scripts/backup.sh load pre-migration --db demo --drop-existing
#
#   # Save/list/load against an external S3 source
#   ./scripts/backup.sh save --name prod-snap --db demo \
#     --endpoint https://s3.ap-southeast-1.amazonaws.com \
#     --bucket my-ch-backups --region ap-southeast-1 \
#     --access-key AKIA... --secret-key ... --url-style virtual
#
#   ./scripts/backup.sh list \
#     --endpoint https://s3.ap-southeast-1.amazonaws.com \
#     --bucket my-ch-backups --region ap-southeast-1 \
#     --access-key AKIA... --secret-key ... --url-style virtual
#
#   ./scripts/backup.sh load prod-snap --db demo --drop-existing \
#     --endpoint https://s3.ap-southeast-1.amazonaws.com \
#     --bucket my-ch-backups --region ap-southeast-1 \
#     --access-key AKIA... --secret-key ... --url-style virtual

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=./shared/resolve_s3_config.sh
source "${PROJECT_ROOT}/scripts/shared/resolve_s3_config.sh"

load_env "${PROJECT_ROOT}"

print_usage() {
  cat <<EOF
Usage:
  $0 save [options]
  $0 list [options]
  $0 load <backup_name> [options]

Backup scope options (save / load):
  --name <name>           Backup name (save defaults to UTC timestamp; load accepts positional or --name)
  --all                   Back up or restore all user databases (default)
  --db <database>         Back up or restore a single database
  --table <db.table>      Back up or restore a single table
  --as-db <target_db>     (load + --db only) Restore database under a different name
  --allow-non-empty       (load only) Allow restoring into existing non-empty tables
  --drop-existing         (load + --db|--table only) Drop target DB/table ON CLUSTER before restoring

S3 target options (optional; defaults to local compose RustFS when --endpoint/S3_ENDPOINT is unset):
  --endpoint <url>        External S3 endpoint URL (env: S3_ENDPOINT)
  --bucket <name>         S3 bucket name (env: S3_BUCKET; default: ${RUSTFS_BUCKET})
  --prefix <path>         S3 key prefix (env: S3_PREFIX; default: ${BACKUP_S3_PREFIX})
  --region <region>       S3 signing region (env: S3_REGION / AWS_REGION; default: ${BACKUP_S3_REGION})
  --access-key <key>      S3 access key (env: S3_ACCESS_KEY / AWS_ACCESS_KEY_ID)
  --secret-key <secret>   S3 secret key (env: S3_SECRET_KEY / AWS_SECRET_ACCESS_KEY)
  --url-style <style>     URL addressing style: path | virtual (env: S3_URL_STYLE; default: path)
  -h, --help              Show this help message
EOF
}

command_name="${1:-}"
if [[ -z "${command_name}" || "${command_name}" == "-h" || "${command_name}" == "--help" ]]; then
  print_usage
  exit 0
fi
shift

backup_name=""
scope_type="all"
scope_target=""
scope_explicit="false"
as_db=""
allow_non_empty="false"
drop_existing="false"

opt_endpoint=""
opt_bucket=""
opt_prefix=""
opt_region=""
opt_access_key=""
opt_secret_key=""
opt_url_style=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --name)
      backup_name="${2:-}"
      shift 2
      ;;
    --all)
      if [[ "${scope_explicit}" == "true" ]]; then
        echo "Error: Specify only one of --all, --db, or --table." >&2
        exit 1
      fi
      scope_type="all"
      scope_target=""
      scope_explicit="true"
      shift
      ;;
    --db)
      if [[ "${scope_explicit}" == "true" ]]; then
        echo "Error: Specify only one of --all, --db, or --table." >&2
        exit 1
      fi
      scope_type="db"
      scope_target="${2:-}"
      scope_explicit="true"
      shift 2
      ;;
    --table)
      if [[ "${scope_explicit}" == "true" ]]; then
        echo "Error: Specify only one of --all, --db, or --table." >&2
        exit 1
      fi
      scope_type="table"
      scope_target="${2:-}"
      scope_explicit="true"
      shift 2
      ;;
    --as-db)
      as_db="${2:-}"
      shift 2
      ;;
    --allow-non-empty)
      allow_non_empty="true"
      shift
      ;;
    --drop-existing)
      drop_existing="true"
      shift
      ;;
    --endpoint)
      opt_endpoint="${2:-}"
      shift 2
      ;;
    --bucket)
      opt_bucket="${2:-}"
      shift 2
      ;;
    --prefix)
      opt_prefix="${2:-}"
      shift 2
      ;;
    --region)
      opt_region="${2:-}"
      shift 2
      ;;
    --access-key)
      opt_access_key="${2:-}"
      shift 2
      ;;
    --secret-key)
      opt_secret_key="${2:-}"
      shift 2
      ;;
    --url-style)
      opt_url_style="${2:-}"
      shift 2
      ;;
    -h|--help)
      print_usage
      exit 0
      ;;
    -*)
      echo "Error: Unknown option '$1'." >&2
      print_usage >&2
      exit 1
      ;;
    *)
      if [[ "${command_name}" == "load" && -z "${backup_name}" ]]; then
        backup_name="$1"
        shift
      else
        echo "Error: Unexpected positional argument '$1'." >&2
        print_usage >&2
        exit 1
      fi
      ;;
  esac
done

resolve_s3_config \
  "${opt_endpoint}" \
  "${opt_bucket}" \
  "${opt_prefix}" \
  "${opt_region}" \
  "${opt_access_key}" \
  "${opt_secret_key}" \
  "${opt_url_style}"

case "${command_name}" in
  save)
    if [[ -z "${backup_name}" ]]; then
      backup_name="$(date -u +%Y%m%dT%H%M%SZ)"
    fi
    "${PROJECT_ROOT}/scripts/subs/backup/save_backup.sh" \
      "${backup_name}" \
      "${scope_type}" \
      "${scope_target}"
    ;;
  list)
    "${PROJECT_ROOT}/scripts/subs/backup/list_backups.sh"
    ;;
  load)
    if [[ -z "${backup_name}" ]]; then
      echo "Error: 'load' requires a backup name (positional or --name)." >&2
      exit 1
    fi
    "${PROJECT_ROOT}/scripts/subs/backup/load_backup.sh" \
      "${backup_name}" \
      "${scope_type}" \
      "${scope_target}" \
      "${as_db}" \
      "${allow_non_empty}" \
      "${drop_existing}"
    ;;
  *)
    echo "Error: Unknown command '${command_name}'. Expected 'save', 'list', or 'load'." >&2
    print_usage >&2
    exit 1
    ;;
esac
