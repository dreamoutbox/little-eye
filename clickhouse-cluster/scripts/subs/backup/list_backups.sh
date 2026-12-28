#!/usr/bin/env bash
# Lists ClickHouse backups stored at the resolved S3 endpoint, bucket, and prefix.
# Expects S3_HOST_ENDPOINT and S3_EFFECTIVE_* variables to be exported by resolve_s3_config.
#
# Usage:
#   ./scripts/subs/backup/list_backups.sh
#
# Example:
#   ./scripts/subs/backup/list_backups.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=../../shared/resolve_s3_config.sh
source "${PROJECT_ROOT}/scripts/shared/resolve_s3_config.sh"
# shellcheck source=../../shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

load_env "${PROJECT_ROOT}"

if [[ -z "${S3_HOST_ENDPOINT:-}" ]]; then
  resolve_s3_config "" "" "" "" "" "" ""
fi

prefix_display="${S3_EFFECTIVE_PREFIX:+/${S3_EFFECTIVE_PREFIX}}"
log_info "Listing backups in s3://${S3_EFFECTIVE_BUCKET}${prefix_display} (endpoint: ${S3_HOST_ENDPOINT})..."

python3 -B "${SCRIPT_DIR}/s3_list_backups.py" \
  --endpoint "${S3_HOST_ENDPOINT}" \
  --bucket "${S3_EFFECTIVE_BUCKET}" \
  --prefix "${S3_EFFECTIVE_PREFIX}" \
  --region "${S3_EFFECTIVE_REGION}" \
  --url-style "${S3_EFFECTIVE_URL_STYLE}"
