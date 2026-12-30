#!/usr/bin/env bash
# Disables swap immediately and comments out active swap entries in /etc/fstab
# on the target VPS for Kubernetes node stability.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#     ./scripts/subs/vps-k8s/disable_remote_swap.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/run_vps_sudo.sh
source "${REPO_ROOT}/scripts/shared/run_vps_sudo.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

log_info "Disabling swap on ${VPS_IP}..."
run_vps_sudo '
  set -euo pipefail
  swapoff -a
  if [ -f /etc/fstab ]; then
    sed -i.bak "/^[[:space:]]*[^#].*[[:space:]]swap[[:space:]]/s/^/#/" /etc/fstab
  fi
  free -h | grep -i swap || true
' < /dev/null

log_info "Swap disabled."
