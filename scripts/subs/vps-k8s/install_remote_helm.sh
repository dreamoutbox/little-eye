#!/usr/bin/env bash
# Ensures Helm v3 is installed on the target VPS for deploying the operator chart.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#     ./scripts/subs/vps-k8s/install_remote_helm.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/run_vps_sudo.sh
source "${REPO_ROOT}/scripts/shared/run_vps_sudo.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

if run_vps_sudo 'command -v helm >/dev/null 2>&1' < /dev/null; then
  log_info "Helm is already installed on ${VPS_IP}."
  exit 0
fi

log_info "Installing Helm v3 on ${VPS_IP}..."
run_vps_sudo '
  set -euo pipefail
  curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | USE_SUDO=false bash
  helm version --short
' < /dev/null

log_info "Helm installed on ${VPS_IP}."
