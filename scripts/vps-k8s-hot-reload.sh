#!/usr/bin/env bash
# Builds local Docker images (including the operator), streams them over SSH
# directly into a remote VPS k3s cluster's containerd store (bypassing GHCR),
# and restarts the matching Deployments for fast hot-reloading.
#
# Usage:
#   ./scripts/vps-k8s-hot-reload.sh --user <user> --ip <ip> --key <private-key> [options] [service...]
#
# Required arguments:
#   -u, --user <user>               SSH username on the VPS
#   -i, --ip <ip-or-host>           VPS public IP address or hostname
#   -k, --key <path>                Path to the SSH private key file
#
# Optional arguments:
#   -p, --port <port>               SSH port (default: 22)
#       --registry <prefix>         Cluster image registry prefix (default: ghcr.io/dreamoutbox/little-eye)
#       --tag <tag>                 Cluster image tag to overwrite in k3s (default: latest)
#       --instance <name>           LittleEye CR instance name (default: vps)
#       --namespace <ns>            LittleEye workload namespace (default: little-eye)
#       --operator-namespace <ns>   Operator namespace (default: little-eye-system)
#       --operator-release <name>   Operator Helm release name (default: little-eye-operator)
#       --platform <os/arch>        Target Docker platform (default: auto-detected from VPS)
#       --skip-build                Skip docker build and push existing local images
#       --no-cache                  Pass --no-cache to docker build
#   -h, --help                      Show this help message
#
# Services (default: all):
#   operator ingest-server trace-consumer api-server dashboard demo-apps
#
# Examples:
#   # Rebuild and hot-reload only operator and demo-apps
#   ./scripts/vps-k8s-hot-reload.sh \
#     --user root --ip 203.0.113.10 --key ~/.ssh/id_ed25519 \
#     operator demo-apps
#
#   # Rebuild and hot-reload all services
#   ./scripts/vps-k8s-hot-reload.sh \
#     -u ubuntu -i 203.0.113.10 -k ~/.ssh/vps_key

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/get_image_ref.sh
source "${REPO_ROOT}/scripts/shared/get_image_ref.sh"
# shellcheck source=./shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

readonly ALL_SERVICES=(operator ingest-server trace-consumer api-server dashboard demo-apps)

usage() {
  sed -n '2,39p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

vps_user=""
vps_ip=""
vps_key=""
vps_port="22"
image_registry="ghcr.io/dreamoutbox/little-eye"
image_tag="latest"
instance_name="vps"
namespace="little-eye"
operator_namespace="little-eye-system"
operator_release="little-eye-operator"
target_platform=""
skip_build="false"
no_cache="false"
services=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    -u|--user)
      vps_user="${2:?Missing value for $1}"
      shift 2
      ;;
    -i|--ip)
      vps_ip="${2:?Missing value for $1}"
      shift 2
      ;;
    -k|--key)
      vps_key="${2:?Missing value for $1}"
      shift 2
      ;;
    -p|--port)
      vps_port="${2:?Missing value for $1}"
      shift 2
      ;;
    --registry)
      image_registry="${2:?Missing value for $1}"
      shift 2
      ;;
    --tag)
      image_tag="${2:?Missing value for $1}"
      shift 2
      ;;
    --instance)
      instance_name="${2:?Missing value for $1}"
      shift 2
      ;;
    --namespace)
      namespace="${2:?Missing value for $1}"
      shift 2
      ;;
    --operator-namespace)
      operator_namespace="${2:?Missing value for $1}"
      shift 2
      ;;
    --operator-release)
      operator_release="${2:?Missing value for $1}"
      shift 2
      ;;
    --platform)
      target_platform="${2:?Missing value for $1}"
      shift 2
      ;;
    --skip-build)
      skip_build="true"
      shift
      ;;
    --no-cache)
      no_cache="true"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "Error: Unknown argument '$1'." >&2
      echo "Run '$0 --help' for usage." >&2
      exit 1
      ;;
    *)
      services+=("$1")
      shift
      ;;
  esac
done

if [[ -z "${vps_user}" ]] || [[ -z "${vps_ip}" ]] || [[ -z "${vps_key}" ]]; then
  echo "Error: --user, --ip, and --key are required." >&2
  echo "Run '$0 --help' for usage." >&2
  exit 1
fi

if [[ ${#services[@]} -eq 0 ]]; then
  services=("${ALL_SERVICES[@]}")
fi

for service in "${services[@]}"; do
  get_image_ref "${service}" >/dev/null
done

if ! command -v docker >/dev/null 2>&1; then
  echo "Error: Local 'docker' CLI is required to build and export images." >&2
  exit 1
fi

export VPS_USER="${vps_user}"
export VPS_IP="${vps_ip}"
export VPS_KEY="${vps_key}"
export VPS_PORT="${vps_port}"
export VPS_IMAGE_REGISTRY="${image_registry}"
export VPS_IMAGE_TAG="${image_tag}"
export LITTLE_EYE_INSTANCE="${instance_name}"
export LITTLE_EYE_NAMESPACE="${namespace}"
export OPERATOR_NAMESPACE="${operator_namespace}"
export OPERATOR_RELEASE="${operator_release}"
export VPS_SKIP_BUILD="${skip_build}"
export VPS_DOCKER_NO_CACHE="${no_cache}"

"${REPO_ROOT}/scripts/subs/vps-k8s/check_remote_ssh.sh"

if [[ -z "${target_platform}" ]]; then
  target_platform="$("${REPO_ROOT}/scripts/subs/vps-k8s/detect_remote_platform.sh")"
fi
export VPS_TARGET_PLATFORM="${target_platform}"

log_info "Hot-reloading [${services[*]}] (${VPS_TARGET_PLATFORM}) on ${VPS_USER}@${VPS_IP}..."

"${REPO_ROOT}/scripts/subs/vps-k8s/push_local_images_to_k3s.sh" "${services[@]}"
"${REPO_ROOT}/scripts/subs/vps-k8s/restart_remote_workloads.sh" "${services[@]}"

log_info "Hot-reload complete for: ${services[*]}"
