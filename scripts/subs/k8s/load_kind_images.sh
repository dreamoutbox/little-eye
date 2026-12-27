#!/usr/bin/env bash
# Loads local little-eye Docker images into a local kind cluster.
#
# Usage:
#   ./scripts/subs/k8s/load_kind_images.sh [service...]
#
# Examples:
#   ./scripts/subs/k8s/load_kind_images.sh
#   KIND_CLUSTER=little-eye ./scripts/subs/k8s/load_kind_images.sh operator api-server

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/get_image_ref.sh
source "${REPO_ROOT}/scripts/shared/get_image_ref.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

readonly DEFAULT_SERVICES=(operator ingest-server trace-consumer api-server dashboard demo-apps)
readonly CLUSTER_NAME="${KIND_CLUSTER:-kind}"

services=("$@")
if [[ ${#services[@]} -eq 0 ]]; then
  services=("${DEFAULT_SERVICES[@]}")
fi

for service in "${services[@]}"; do
  image_ref="$(get_image_ref "${service}")"
  log_info "Loading ${image_ref} into kind cluster '${CLUSTER_NAME}'..."
  kind load docker-image "${image_ref}" --name "${CLUSTER_NAME}"
done
