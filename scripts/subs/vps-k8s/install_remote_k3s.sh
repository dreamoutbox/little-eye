#!/usr/bin/env bash
# Installs k3s on the target VPS (skipping install if already present), enables
# the k3s systemd service, and waits until the node reports Ready.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#   VPS_K3S_VERSION=v1.31.2+k3s1 \
#     ./scripts/subs/vps-k8s/install_remote_k3s.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/run_vps_sudo.sh
source "${REPO_ROOT}/scripts/shared/run_vps_sudo.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

k3s_version="${VPS_K3S_VERSION:-}"
if [[ -n "${k3s_version}" ]] && [[ "${k3s_version}" =~ [^A-Za-z0-9.+_-] ]]; then
  echo "Error: Unsupported characters in k3s version '${k3s_version}'." >&2
  exit 1
fi

if [[ "${VPS_IP}" =~ [^A-Za-z0-9.:-] ]]; then
  echo "Error: Unsupported characters in VPS_IP '${VPS_IP}'." >&2
  exit 1
fi

quoted_version="$(printf '%q' "${k3s_version}")"
quoted_ip="$(printf '%q' "${VPS_IP}")"

log_info "Installing k3s on ${VPS_IP}..."
run_vps_sudo "
  set -euo pipefail
  if command -v k3s >/dev/null 2>&1; then
    echo 'k3s already installed, skipping install'
  else
    if [ -n ${quoted_version} ]; then
      curl -sfL https://get.k3s.io | INSTALL_K3S_VERSION=${quoted_version} sh -s - server --tls-san ${quoted_ip}
    else
      curl -sfL https://get.k3s.io | sh -s - server --tls-san ${quoted_ip}
    fi
  fi
  systemctl enable --now k3s
  systemctl is-active --quiet k3s && echo 'k3s service active'
" < /dev/null

log_info "Waiting for k3s node to reach Ready status..."
# shellcheck disable=SC2016
run_vps_sudo '
  set -euo pipefail
  for _ in $(seq 1 30); do
    if k3s kubectl get nodes 2>/dev/null | grep -q " Ready"; then
      k3s kubectl get nodes
      exit 0
    fi
    sleep 2
  done
  echo "Error: Timed out waiting for Ready k3s node." >&2
  exit 1
' < /dev/null

log_info "k3s node is Ready."
