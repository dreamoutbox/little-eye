#!/usr/bin/env bash
# Installs Docker Engine and Docker Compose v2 on the target VPS using the
# official convenience script from https://get.docker.com.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#     ./scripts/subs/vps/install_remote_docker.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

log_info "Docker not found on ${VPS_USER}@${VPS_IP}. Installing via https://get.docker.com..."

run_vps_ssh 'command -v curl >/dev/null 2>&1' < /dev/null || {
  echo "Error: curl is required on ${VPS_USER}@${VPS_IP} to install Docker." >&2
  exit 1
}

run_vps_ssh 'if [ "$(id -u)" -eq 0 ]; then curl -fsSL https://get.docker.com | sh; elif command -v sudo >/dev/null 2>&1; then curl -fsSL https://get.docker.com | sudo -n sh; else echo "Error: root or passwordless sudo is required to install Docker." >&2; exit 1; fi' < /dev/null || {
  echo "Error: Failed to install Docker on ${VPS_USER}@${VPS_IP}." >&2
  exit 1
}

log_info "Docker installed on ${VPS_USER}@${VPS_IP}."
