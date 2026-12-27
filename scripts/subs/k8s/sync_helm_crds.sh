#!/usr/bin/env bash
# Regenerates operator CRD manifests and syncs them into charts/little-eye-operator/crds/.
#
# Usage:
#   ./scripts/subs/k8s/sync_helm_crds.sh
#
# Example:
#   ./scripts/subs/k8s/sync_helm_crds.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

log_info "Generating operator CRD and RBAC manifests..."
make -C "${REPO_ROOT}/operator" manifests generate

mkdir -p "${REPO_ROOT}/charts/little-eye-operator/crds"
cp "${REPO_ROOT}/operator/config/crd/bases/littleeye.io_littleeyes.yaml" \
  "${REPO_ROOT}/charts/little-eye-operator/crds/littleeye.io_littleeyes.yaml"

log_info "Synced CRD to charts/little-eye-operator/crds/littleeye.io_littleeyes.yaml."
