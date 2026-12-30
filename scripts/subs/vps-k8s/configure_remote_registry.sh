#!/usr/bin/env bash
# Configures k3s private container registry authentication (/etc/rancher/k3s/registries.yaml)
# when VPS_REGISTRY_USER and VPS_REGISTRY_PASS_ENV are provided.
#
# Usage:
#   GHCR_TOKEN=ghp_xxx VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#   VPS_IMAGE_REGISTRY=ghcr.io/dreamoutbox/little-eye \
#   VPS_REGISTRY_USER=my-user VPS_REGISTRY_PASS_ENV=GHCR_TOKEN \
#     ./scripts/subs/vps-k8s/configure_remote_registry.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/run_vps_sudo.sh
source "${REPO_ROOT}/scripts/shared/run_vps_sudo.sh"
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

image_registry="${VPS_IMAGE_REGISTRY:-ghcr.io/dreamoutbox/little-eye}"
registry_host="${image_registry%%/*}"

# Escape single quotes for YAML single-quoted scalars (' -> '').
yaml_host="${registry_host//\'/\'\'}"
yaml_user="${registry_user//\'/\'\'}"
yaml_pass="${registry_password//\'/\'\'}"

log_info "Configuring k3s registry credentials for '${registry_host}'..."
printf "configs:\n  '%s':\n    auth:\n      username: '%s'\n      password: '%s'\n" \
  "${yaml_host}" "${yaml_user}" "${yaml_pass}" \
  | run_vps_sudo '
      set -euo pipefail
      mkdir -p /etc/rancher/k3s
      umask 077
      cat > /etc/rancher/k3s/registries.yaml
      chmod 600 /etc/rancher/k3s/registries.yaml
      if systemctl is-active --quiet k3s 2>/dev/null; then
        systemctl restart k3s
      fi
    '

log_info "k3s registry credentials configured."
