#!/usr/bin/env bash
# Shared helper: resolves effective S3 target settings from CLI flags, env vars, or local RustFS defaults.
# When no external endpoint is specified (via --endpoint or S3_ENDPOINT), defaults to the compose RustFS service.
#
# Usage (sourced by cluster scripts):
#   source "${PROJECT_ROOT}/scripts/shared/resolve_s3_config.sh"
#   resolve_s3_config "${opt_endpoint}" "${opt_bucket}" "${opt_prefix}" "${opt_region}" \
#     "${opt_access_key}" "${opt_secret_key}" "${opt_url_style}"

# Resolves and exports S3_IS_LOCAL_RUSTFS, S3_HOST_ENDPOINT, S3_CLICKHOUSE_ENDPOINT,
# S3_EFFECTIVE_BUCKET, S3_EFFECTIVE_PREFIX, S3_EFFECTIVE_REGION,
# S3_EFFECTIVE_ACCESS_KEY, S3_EFFECTIVE_SECRET_KEY, and S3_EFFECTIVE_URL_STYLE.
# Params:
#   $1 - opt_endpoint: CLI --endpoint override (empty uses S3_ENDPOINT or local RustFS)
#   $2 - opt_bucket: CLI --bucket override
#   $3 - opt_prefix: CLI --prefix override
#   $4 - opt_region: CLI --region override
#   $5 - opt_access_key: CLI --access-key override
#   $6 - opt_secret_key: CLI --secret-key override
#   $7 - opt_url_style: CLI --url-style override ("path" or "virtual")
resolve_s3_config() {
  local opt_endpoint="${1:-}"
  local opt_bucket="${2:-}"
  local opt_prefix="${3:-}"
  local opt_region="${4:-}"
  local opt_access_key="${5:-}"
  local opt_secret_key="${6:-}"
  local opt_url_style="${7:-}"

  local external_endpoint="${opt_endpoint:-${S3_ENDPOINT:-}}"
  local raw_prefix="${opt_prefix:-${S3_PREFIX:-${BACKUP_S3_PREFIX:-backups}}}"
  raw_prefix="${raw_prefix#/}"
  raw_prefix="${raw_prefix%/}"

  local url_style="${opt_url_style:-${S3_URL_STYLE:-path}}"
  if [[ "${url_style}" != "path" && "${url_style}" != "virtual" ]]; then
    echo "Error: --url-style must be 'path' or 'virtual', got '${url_style}'." >&2
    exit 1
  fi

  if [[ -z "${external_endpoint}" ]]; then
    export S3_IS_LOCAL_RUSTFS="true"
    export S3_HOST_ENDPOINT="http://127.0.0.1:${RUSTFS_API_PORT}"
    export S3_CLICKHOUSE_ENDPOINT="http://rustfs:9000"
    export S3_EFFECTIVE_BUCKET="${opt_bucket:-${S3_BUCKET:-${RUSTFS_BUCKET}}}"
    export S3_EFFECTIVE_ACCESS_KEY="${opt_access_key:-${S3_ACCESS_KEY:-${RUSTFS_ACCESS_KEY}}}"
    export S3_EFFECTIVE_SECRET_KEY="${opt_secret_key:-${S3_SECRET_KEY:-${RUSTFS_SECRET_KEY}}}"
    export S3_EFFECTIVE_REGION="${opt_region:-${S3_REGION:-${BACKUP_S3_REGION}}}"
    export S3_EFFECTIVE_PREFIX="${raw_prefix}"
    export S3_EFFECTIVE_URL_STYLE="${url_style}"
    return 0
  fi

  local clean_endpoint="${external_endpoint%/}"
  if [[ ! "${clean_endpoint}" =~ ^https?:// ]]; then
    echo "Error: --endpoint must start with http:// or https://, got '${external_endpoint}'." >&2
    exit 1
  fi

  local bucket="${opt_bucket:-${S3_BUCKET:-}}"
  local access_key="${opt_access_key:-${S3_ACCESS_KEY:-${AWS_ACCESS_KEY_ID:-}}}"
  local secret_key="${opt_secret_key:-${S3_SECRET_KEY:-${AWS_SECRET_ACCESS_KEY:-}}}"
  local region="${opt_region:-${S3_REGION:-${AWS_REGION:-${AWS_DEFAULT_REGION:-${BACKUP_S3_REGION}}}}}"

  if [[ -z "${bucket}" ]]; then
    echo "Error: External S3 requires --bucket (or S3_BUCKET)." >&2
    exit 1
  fi

  if [[ -z "${access_key}" || -z "${secret_key}" ]]; then
    echo "Error: External S3 requires --access-key and --secret-key (or S3_ACCESS_KEY/S3_SECRET_KEY or AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY)." >&2
    exit 1
  fi

  export S3_IS_LOCAL_RUSTFS="false"
  export S3_HOST_ENDPOINT="${clean_endpoint}"
  export S3_CLICKHOUSE_ENDPOINT="${clean_endpoint}"
  export S3_EFFECTIVE_BUCKET="${bucket}"
  export S3_EFFECTIVE_ACCESS_KEY="${access_key}"
  export S3_EFFECTIVE_SECRET_KEY="${secret_key}"
  export S3_EFFECTIVE_REGION="${region}"
  export S3_EFFECTIVE_PREFIX="${raw_prefix}"
  export S3_EFFECTIVE_URL_STYLE="${url_style}"
}
