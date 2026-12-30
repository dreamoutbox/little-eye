#!/usr/bin/env bash
# Builds selected little-eye Docker images locally (unless VPS_SKIP_BUILD=true),
# tags them to match the cluster's registry/tag, and streams them over SSH
# directly into k3s containerd (k8s.io namespace).
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#   VPS_IMAGE_REGISTRY=ghcr.io/dreamoutbox/little-eye VPS_IMAGE_TAG=latest \
#   VPS_TARGET_PLATFORM=linux/amd64 \
#     ./scripts/subs/vps-k8s/push_local_images_to_k3s.sh operator demo-apps

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/get_image_ref.sh
source "${REPO_ROOT}/scripts/shared/get_image_ref.sh"
# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/run_vps_sudo.sh
source "${REPO_ROOT}/scripts/shared/run_vps_sudo.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

if [[ $# -eq 0 ]]; then
  echo "Usage: $0 <service> [service...]" >&2
  exit 1
fi

image_registry="${VPS_IMAGE_REGISTRY:-ghcr.io/dreamoutbox/little-eye}"
image_registry="${image_registry%/}"
image_tag="${VPS_IMAGE_TAG:-latest}"
target_platform="${VPS_TARGET_PLATFORM:-linux/amd64}"
skip_build="${VPS_SKIP_BUILD:-false}"
no_cache="${VPS_DOCKER_NO_CACHE:-false}"

build_args=(--platform "${target_platform}")
if [[ "${no_cache}" == "true" ]]; then
  build_args+=(--no-cache)
fi

target_refs=()
for service in "$@"; do
  local_ref="$(get_image_ref "${service}")"
  target_ref="${image_registry}/${service}:${image_tag}"

  if [[ "${skip_build}" != "true" ]]; then
    "${REPO_ROOT}/scripts/subs/build/build_image.sh" "${service}" "${build_args[@]}"
  elif ! docker image inspect "${local_ref}" >/dev/null 2>&1; then
    echo "Error: Local image '${local_ref}' not found (remove --skip-build to build it)." >&2
    exit 1
  fi

  log_info "Tagging ${local_ref} -> ${target_ref}..."
  docker tag "${local_ref}" "${target_ref}"
  target_refs+=("${target_ref}")
done

log_info "Streaming ${#target_refs[@]} image(s) over SSH into k3s containerd on ${VPS_IP}..."
docker save "${target_refs[@]}" \
  | gzip -1 \
  | run_vps_sudo 'gunzip -c | k3s ctr -n k8s.io images import -'

log_info "Imported images into k3s containerd: ${target_refs[*]}"
