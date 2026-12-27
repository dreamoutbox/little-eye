#!/usr/bin/env bash
# Prepares the remote .env file on the VPS:
# - If VPS_ENV_FILE is specified, uploads it directly (chmod 600).
# - Otherwise, if remote .env does not exist yet, renders one from examples/vps/.env.example
#   with VPS_IP, VPS_IMAGE_REGISTRY, VPS_IMAGE_TAG, and generated secrets.
# - If remote .env already exists, preserves existing secrets and updates VPS_HOST / image settings.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#   VPS_IMAGE_REGISTRY=ghcr.io/my-org/little-eye VPS_IMAGE_TAG=latest \
#     ./scripts/subs/vps/prepare_remote_env.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"
# shellcheck source=../../shared/generate_hex_secret.sh
source "${REPO_ROOT}/scripts/shared/generate_hex_secret.sh"

remote_dir="${VPS_REMOTE_DIR:-/opt/little-eye}"
remote_env="${remote_dir}/.env"
quoted_remote_dir="$(printf '%q' "${remote_dir}")"
quoted_remote_env="$(printf '%q' "${remote_env}")"

if [[ -n "${VPS_ENV_FILE:-}" ]]; then
  if [[ ! -f "${VPS_ENV_FILE}" ]]; then
    echo "Error: Provided env file not found: ${VPS_ENV_FILE}" >&2
    exit 1
  fi
  log_info "Uploading env file ${VPS_ENV_FILE} to ${remote_env}..."
  run_vps_ssh "mkdir -p ${quoted_remote_dir} && umask 077 && cat > ${quoted_remote_env} && chmod 600 ${quoted_remote_env}" < "${VPS_ENV_FILE}"
  exit 0
fi

image_tag="${VPS_IMAGE_TAG:-latest}"
image_registry="${VPS_IMAGE_REGISTRY:-}"
combined_values="${VPS_IP}${image_tag}${image_registry}"
if [[ "${combined_values}" =~ [^A-Za-z0-9._:/-] ]]; then
  echo "Error: VPS_IP, IMAGE_TAG, and IMAGE_REGISTRY contain unsupported characters." >&2
  exit 1
fi

if run_vps_ssh "test -f ${quoted_remote_env}" < /dev/null; then
  log_info "Remote ${remote_env} already exists; preserving existing credentials."
  existing_env="$(run_vps_ssh "cat ${quoted_remote_env}" < /dev/null)"
  updated_env="$(printf '%s\n' "${existing_env}" \
    | sed -e "s|^VPS_HOST=.*|VPS_HOST=${VPS_IP}|" \
          -e "s|^IMAGE_TAG=.*|IMAGE_TAG=${image_tag}|")"
  if [[ -n "${image_registry}" ]]; then
    updated_env="$(printf '%s\n' "${updated_env}" \
      | sed -e "s|^IMAGE_REGISTRY=.*|IMAGE_REGISTRY=${image_registry}|")"
  fi
  printf '%s\n' "${updated_env}" \
    | run_vps_ssh "umask 077 && tmp=\$(mktemp ${quoted_remote_dir}/.env.XXXXXX) && cat > \"\$tmp\" && mv \"\$tmp\" ${quoted_remote_env} && chmod 600 ${quoted_remote_env}"
  exit 0
fi

if [[ -z "${image_registry}" ]]; then
  echo "Error: --registry <image-registry> (or --env-file <path>) is required when remote .env does not exist." >&2
  exit 1
fi

template_path="${REPO_ROOT}/examples/vps/.env.example"
clickhouse_password="$(generate_hex_secret 16)"
api_key="$(generate_hex_secret 24)"

log_info "Generating initial ${remote_env} from examples/vps/.env.example..."
sed \
  -e "s|^IMAGE_REGISTRY=.*|IMAGE_REGISTRY=${image_registry}|" \
  -e "s|^IMAGE_TAG=.*|IMAGE_TAG=${image_tag}|" \
  -e "s|^VPS_HOST=.*|VPS_HOST=${VPS_IP}|" \
  -e "s|^CLICKHOUSE_PASSWORD=.*|CLICKHOUSE_PASSWORD=${clickhouse_password}|" \
  -e "s|^API_KEYS=.*|API_KEYS=${api_key}|" \
  "${template_path}" \
  | run_vps_ssh "mkdir -p ${quoted_remote_dir} && umask 077 && cat > ${quoted_remote_env} && chmod 600 ${quoted_remote_env}"

log_info "Created ${remote_env} on VPS with generated ClickHouse password and API key."
log_info "Generated API key (saved in remote ${remote_env}): ${api_key}"
