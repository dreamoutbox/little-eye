#!/usr/bin/env bash
# Verifies SSH connectivity and checks that Docker Engine and Docker Compose v2
# are installed and accessible on the target VPS.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#     ./scripts/subs/vps/check_remote_prereqs.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

key="${VPS_KEY:?VPS_KEY is required}"
if [[ ! -f "${key}" ]]; then
  echo "Error: SSH private key file not found: ${key}" >&2
  exit 1
fi

log_info "Checking SSH connectivity and Docker prerequisites on ${VPS_USER}@${VPS_IP}..."
run_vps_ssh 'true' < /dev/null || {
  echo "Error: Failed to connect to ${VPS_USER}@${VPS_IP} via SSH." >&2
  echo "Ensure SSH access works with the provided user, IP, port, and key." >&2
  exit 1
}

if ! run_vps_ssh 'command -v docker >/dev/null 2>&1' < /dev/null; then
  "${REPO_ROOT}/scripts/subs/vps/install_remote_docker.sh"
fi

run_vps_ssh 'docker info >/dev/null 2>&1 && docker compose version >/dev/null 2>&1' < /dev/null || {
  echo "Error: Failed to verify Docker Engine and Docker Compose v2 on ${VPS_USER}@${VPS_IP}." >&2
  echo "Ensure the user can run 'docker' and 'docker compose'." >&2
  exit 1
}

log_info "Remote Docker prerequisites verified."
