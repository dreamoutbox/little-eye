#!/usr/bin/env bash
# Installs or upgrades the little-eye-operator Helm chart on the target VPS
# k3s cluster using kubernetes-examples/vps/values-vps.yaml and configured image settings.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#   VPS_REMOTE_DIR=/opt/little-eye-k8s \
#   VPS_IMAGE_REGISTRY=ghcr.io/dreamoutbox/little-eye VPS_IMAGE_TAG=latest \
#     ./scripts/subs/vps-k8s/deploy_remote_operator.sh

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
release_name="${OPERATOR_RELEASE:-little-eye-operator}"
operator_namespace="${OPERATOR_NAMESPACE:-little-eye-system}"
image_registry="${VPS_IMAGE_REGISTRY:-ghcr.io/dreamoutbox/little-eye}"
image_registry="${image_registry%/}"
image_tag="${VPS_IMAGE_TAG:-latest}"

operator_repo="${image_registry}/operator"

quoted_remote_dir="$(printf '%q' "${remote_dir}")"
quoted_release="$(printf '%q' "${release_name}")"
quoted_namespace="$(printf '%q' "${operator_namespace}")"
quoted_repo="$(printf '%q' "${operator_repo}")"
quoted_tag="$(printf '%q' "${image_tag}")"

log_info "Deploying operator Helm release '${release_name}' (${operator_repo}:${image_tag})..."
run_vps_sudo "
  set -euo pipefail
  export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
  helm upgrade --install ${quoted_release} ${quoted_remote_dir}/charts/little-eye-operator \
    --namespace ${quoted_namespace} \
    --create-namespace \
    -f ${quoted_remote_dir}/kubernetes-examples/vps/values-vps.yaml \
    --set image.repository=${quoted_repo} \
    --set image.tag=${quoted_tag} \
    --wait \
    --timeout 240s
" < /dev/null

log_info "Operator Helm release '${release_name}' is ready."
