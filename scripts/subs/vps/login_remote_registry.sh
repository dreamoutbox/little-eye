#!/usr/bin/env bash
# Logs Docker on the target VPS into the configured container registry when
# VPS_REGISTRY_USER and VPS_REGISTRY_PASS_ENV are provided.
#
# Usage:
#   GHCR_TOKEN=ghp_xxx VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#   VPS_REGISTRY_USER=my-user VPS_REGISTRY_PASS_ENV=GHCR_TOKEN \
#     ./scripts/subs/vps/login_remote_registry.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/read_remote_env_value.sh
source "${REPO_ROOT}/scripts/shared/read_remote_env_value.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

registry_user="${VPS_REGISTRY_USER:-}"
pass_env_name="${VPS_REGISTRY_PASS_ENV:-}"

if [[ -z "${registry_user}" ]] && [[ -z "${pass_env_name}" ]]; then
  exit 0
fi

if [[ -z "${registry_user}" ]] || [[ -z "${pass_env_name}" ]]; then
  echo "Error: Both --registry-user and --registry-pass-env must be set together." >&2
  exit 1
fi

registry_password="${!pass_env_name:-}"
if [[ -z "${registry_password}" ]]; then
  echo "Error: Environment variable '${pass_env_name}' is unset or empty." >&2
  exit 1
fi

remote_dir="${VPS_REMOTE_DIR:-/opt/little-eye}"
image_registry="${VPS_IMAGE_REGISTRY:-}"
if [[ -z "${image_registry}" ]]; then
  image_registry="$(read_remote_env_value "${remote_dir}/.env" "IMAGE_REGISTRY" "")"
fi

if [[ -z "${image_registry}" ]]; then
  echo "Error: Unable to determine IMAGE_REGISTRY for docker login." >&2
  exit 1
fi

registry_host="${image_registry%%/*}"
quoted_host="$(printf '%q' "${registry_host}")"
quoted_user="$(printf '%q' "${registry_user}")"

log_info "Logging into container registry '${registry_host}' on VPS..."
printf '%s\n' "${registry_password}" \
  | run_vps_ssh "docker login ${quoted_host} -u ${quoted_user} --password-stdin"
log_info "Registry login succeeded."
