#!/usr/bin/env bash
# Ensures the resolved S3 bucket exists before backup operations or after compose-up.
# Reads S3_HOST_ENDPOINT, S3_EFFECTIVE_BUCKET, S3_EFFECTIVE_REGION, S3_EFFECTIVE_URL_STYLE,
# S3_EFFECTIVE_ACCESS_KEY, and S3_EFFECTIVE_SECRET_KEY from the environment.
#
# Usage:
#   ./scripts/subs/backup/ensure_s3_bucket.sh
#
# Example (defaults to local RustFS):
#   ./scripts/subs/backup/ensure_s3_bucket.sh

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

result="$(python3 -B "${SCRIPT_DIR}/s3_ensure_bucket.py" \
  --endpoint "${S3_HOST_ENDPOINT}" \
  --bucket "${S3_EFFECTIVE_BUCKET}" \
  --region "${S3_EFFECTIVE_REGION}" \
  --url-style "${S3_EFFECTIVE_URL_STYLE}")"

if [[ "${result}" == "created" ]]; then
  log_info "Created S3 bucket '${S3_EFFECTIVE_BUCKET}' at ${S3_HOST_ENDPOINT}."
fi
