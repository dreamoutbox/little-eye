#!/usr/bin/env bash
# Verifies SSH connectivity, curl availability, and root or passwordless sudo
# access on the target VPS before k3s provisioning.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#     ./scripts/subs/vps-k8s/check_remote_ssh.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/run_vps_sudo.sh
source "${REPO_ROOT}/scripts/shared/run_vps_sudo.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

key="${VPS_KEY:?VPS_KEY is required}"
if [[ ! -f "${key}" ]]; then
  echo "Error: SSH private key file not found: ${key}" >&2
  exit 1
fi

log_info "Checking SSH connectivity to ${VPS_USER}@${VPS_IP}:${VPS_PORT:-22}..."
run_vps_ssh 'echo ok' < /dev/null >/dev/null || {
  echo "Error: SSH connection failed to ${VPS_USER}@${VPS_IP}:${VPS_PORT:-22}." >&2
  exit 1
}

run_vps_sudo 'command -v curl >/dev/null 2>&1' < /dev/null || {
  echo "Error: curl and root/passwordless sudo are required on ${VPS_USER}@${VPS_IP}." >&2
  exit 1
}

log_info "Remote SSH and sudo prerequisites verified."
