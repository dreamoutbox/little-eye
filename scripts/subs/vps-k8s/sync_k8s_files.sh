#!/usr/bin/env bash
# Uploads charts/little-eye-operator and kubernetes-examples to the target VPS
# staging directory for Helm and kubectl deployment.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#   VPS_REMOTE_DIR=/opt/little-eye-k8s \
#     ./scripts/subs/vps-k8s/sync_k8s_files.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/run_vps_sudo.sh
source "${REPO_ROOT}/scripts/shared/run_vps_sudo.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

remote_dir="${VPS_REMOTE_DIR:-/opt/little-eye-k8s}"
quoted_remote_dir="$(printf '%q' "${remote_dir}")"

if [[ ! -d "${REPO_ROOT}/charts/little-eye-operator" ]]; then
  echo "Error: Operator Helm chart not found at charts/little-eye-operator." >&2
  exit 1
fi

if [[ ! -d "${REPO_ROOT}/kubernetes-examples" ]]; then
  echo "Error: Kubernetes examples directory not found at kubernetes-examples." >&2
  exit 1
fi

log_info "Syncing charts/little-eye-operator and kubernetes-examples to ${VPS_USER}@${VPS_IP}:${remote_dir}..."
tar -C "${REPO_ROOT}" -cf - charts/little-eye-operator kubernetes-examples \
  | run_vps_sudo "mkdir -p ${quoted_remote_dir} && rm -rf ${quoted_remote_dir}/charts/little-eye-operator ${quoted_remote_dir}/kubernetes-examples && tar -xf - -C ${quoted_remote_dir}"

log_info "Kubernetes chart and example manifests synced."
