#!/usr/bin/env bash
# Installs or upgrades the little-eye-operator Helm chart using the kind values file.
#
# Usage:
#   ./scripts/subs/k8s/install_operator.sh
#
# Examples:
#   ./scripts/subs/k8s/install_operator.sh
#   OPERATOR_NAMESPACE=little-eye-system ./scripts/subs/k8s/install_operator.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

readonly RELEASE_NAME="${OPERATOR_RELEASE:-little-eye-operator}"
readonly NAMESPACE="${OPERATOR_NAMESPACE:-little-eye-system}"
readonly IMAGE_TAG="${IMAGE_TAG:-local}"

log_info "Installing Helm release '${RELEASE_NAME}' into namespace '${NAMESPACE}'..."
helm upgrade --install "${RELEASE_NAME}" "${REPO_ROOT}/charts/little-eye-operator" \
  --namespace "${NAMESPACE}" \
  --create-namespace \
  -f "${REPO_ROOT}/kubernetes-examples/kind/values-kind.yaml" \
  --set "image.tag=${IMAGE_TAG}" \
  --wait \
  --timeout 180s

log_info "Operator Helm release '${RELEASE_NAME}' is ready."
