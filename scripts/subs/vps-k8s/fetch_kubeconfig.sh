#!/usr/bin/env bash
# Fetches /etc/rancher/k3s/k3s.yaml from the target VPS, rewrites the API server
# address from 127.0.0.1 to VPS_IP, and saves it locally with 0600 permissions.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#   VPS_K8S_KUBECONFIG=./kubeconfig-203.0.113.10.yaml \
#     ./scripts/subs/vps-k8s/fetch_kubeconfig.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/run_vps_sudo.sh
source "${REPO_ROOT}/scripts/shared/run_vps_sudo.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

local_kubeconfig="${VPS_K8S_KUBECONFIG:-./kubeconfig-${VPS_IP}.yaml}"
kubeconfig_dir="$(dirname "${local_kubeconfig}")"
mkdir -p "${kubeconfig_dir}"

tmp_file="$(mktemp "${local_kubeconfig}.XXXXXX")"
trap 'rm -f "${tmp_file}"' EXIT

log_info "Fetching kubeconfig from ${VPS_IP} to ${local_kubeconfig}..."
run_vps_sudo 'cat /etc/rancher/k3s/k3s.yaml' < /dev/null \
  | sed "s/127.0.0.1/${VPS_IP}/g" > "${tmp_file}"

chmod 600 "${tmp_file}"
mv "${tmp_file}" "${local_kubeconfig}"

log_info "Kubeconfig saved to ${local_kubeconfig}."
