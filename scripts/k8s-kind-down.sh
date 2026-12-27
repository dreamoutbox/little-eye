#!/usr/bin/env bash
# Tears down the kubernetes-examples/kind stack and uninstalls the little-eye-operator Helm release.
#
# Usage:
#   ./scripts/k8s-kind-down.sh
#
# Example:
#   ./scripts/k8s-kind-down.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

readonly EXAMPLE_DIR="${REPO_ROOT}/kubernetes-examples/kind"
readonly RELEASE_NAME="${OPERATOR_RELEASE:-little-eye-operator}"
readonly OPERATOR_NS="${OPERATOR_NAMESPACE:-little-eye-system}"

log_info "Removing LittleEye dev custom resource and dependencies..."
kubectl delete -f "${EXAMPLE_DIR}/littleeye-dev.yaml" --ignore-not-found=true
kubectl delete -f "${EXAMPLE_DIR}/kafka.yaml" --ignore-not-found=true
kubectl delete -f "${EXAMPLE_DIR}/clickhouse.yaml" --ignore-not-found=true
kubectl delete -f "${EXAMPLE_DIR}/secrets.yaml" --ignore-not-found=true
kubectl delete -f "${EXAMPLE_DIR}/namespace.yaml" --ignore-not-found=true

log_info "Uninstalling Helm release '${RELEASE_NAME}' from namespace '${OPERATOR_NS}'..."
helm uninstall "${RELEASE_NAME}" --namespace "${OPERATOR_NS}" --ignore-not-found

log_info "Kubernetes dev stack cleaned up."
