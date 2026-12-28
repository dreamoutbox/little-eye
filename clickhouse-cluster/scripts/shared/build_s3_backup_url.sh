#!/usr/bin/env bash
# Shared helper: builds a ClickHouse-compatible S3 backup URL in path or virtual-hosted style.
#
# Usage (sourced by cluster scripts):
#   source "${PROJECT_ROOT}/scripts/shared/build_s3_backup_url.sh"
#   url="$(build_s3_backup_url "http://rustfs:9000" "clickhouse-backups" "backups" "snap-1" "path")"

# Composes the full S3 URL for a named backup directory.
# Params:
#   $1 - endpoint: base S3 endpoint URL (e.g. http://rustfs:9000 or https://s3.us-east-1.amazonaws.com)
#   $2 - bucket: S3 bucket name
#   $3 - prefix: optional key prefix (may be empty)
#   $4 - backup_name: backup directory name
#   $5 - url_style: "path" (default) or "virtual"
build_s3_backup_url() {
  local endpoint="${1:?endpoint is required}"
  local bucket="${2:?bucket is required}"
  local prefix="${3:-}"
  local backup_name="${4:?backup_name is required}"
  local url_style="${5:-path}"

  local clean_endpoint="${endpoint%/}"
  local clean_prefix="${prefix#/}"
  clean_prefix="${clean_prefix%/}"

  local key_path="${backup_name}"
  if [[ -n "${clean_prefix}" ]]; then
    key_path="${clean_prefix}/${backup_name}"
  fi

  if [[ "${url_style}" == "virtual" ]]; then
    local scheme="${clean_endpoint%%://*}"
    local authority="${clean_endpoint#*://}"
    printf '%s://%s.%s/%s' "${scheme}" "${bucket}" "${authority}" "${key_path}"
    return 0
  fi

  if [[ "${url_style}" != "path" ]]; then
    echo "Error: Unsupported url_style '${url_style}'. Expected 'path' or 'virtual'." >&2
    exit 1
  fi

  printf '%s/%s/%s' "${clean_endpoint}" "${bucket}" "${key_path}"
}
