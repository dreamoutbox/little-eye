#!/usr/bin/env bash
# Builds/loads local images into kind, installs little-eye-operator via Helm,
# and deploys the kubernetes-examples/kind/ stack.
#
# Usage:
#   ./scripts/k8s-kind-up.sh [--build]
#
# Examples:
#   ./scripts/k8s-kind-up.sh
#   ./scripts/k8s-kind-up.sh --build
#   KIND_CLUSTER=my-cluster ./scripts/k8s-kind-up.sh --build

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/get_image_ref.sh
source "${REPO_ROOT}/scripts/shared/get_image_ref.sh"
# shellcheck source=./shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

readonly ALL_SERVICES=(operator ingest-server trace-consumer api-server dashboard demo-apps)

rebuild=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --build)
      rebuild=true
      shift
      ;;
    -h|--help)
      echo "Usage: $0 [--build]"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      echo "Usage: $0 [--build]" >&2
      exit 1
      ;;
  esac
done

if [[ "${rebuild}" == "true" ]]; then
  "${REPO_ROOT}/scripts/build-images.sh" "${ALL_SERVICES[@]}"
else
  for service in "${ALL_SERVICES[@]}"; do
    image_ref="$(get_image_ref "${service}")"
    if ! docker image inspect "${image_ref}" >/dev/null 2>&1; then
      "${REPO_ROOT}/scripts/subs/build/build_image.sh" "${service}"
    fi
  done
fi

"${REPO_ROOT}/scripts/subs/k8s/load_kind_images.sh" "${ALL_SERVICES[@]}"
"${REPO_ROOT}/scripts/subs/k8s/install_operator.sh"
"${REPO_ROOT}/scripts/subs/k8s/apply_kind_example.sh"

log_info "Done. Run ./scripts/k8s-kind-port-forward.sh to access services on localhost."
