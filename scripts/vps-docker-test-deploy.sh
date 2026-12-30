#!/usr/bin/env bash
# Test-deploys the modular ./examples/vps/ Docker Compose stacks to an actual VPS
# over SSH using pre-built container images from a container registry.
#
# Usage:
#   ./scripts/vps-docker-test-deploy.sh --user <user> --ip <ip> --key <private-key> [options]
#
# Required arguments:
#   -u, --user <user>               SSH username on the VPS
#   -i, --ip <ip-or-host>           VPS public IP address or hostname
#   -k, --key <path>                Path to the SSH private key file
#
# Optional arguments:
#   -p, --port <port>               SSH port (default: 22)
#       --remote-dir <dir>          Deployment directory on the VPS (default: /opt/little-eye)
#       --registry <prefix>         Image registry prefix (e.g. ghcr.io/org/little-eye)
#       --tag <tag>                 Image tag to deploy (default: latest)
#       --env-file <path>           Local .env file to upload (default: examples/vps/.env if present)
#       --registry-user <user>      Registry username for remote docker login
#       --registry-pass-env <var>   Local env var name holding the registry token/password
#       --skip-demo-apps            Skip deploying docker-compose.demo-apps.yml
#   -h, --help                      Show this help message
#
# Examples:
#   ./scripts/vps-docker-test-deploy.sh \
#     --user root \
#     --ip 203.0.113.10 \
#     --key ~/.ssh/id_ed25519 \
#     --registry ghcr.io/your-org/little-eye \
#     --tag latest
#
#   GHCR_TOKEN=ghp_xxx ./scripts/vps-docker-test-deploy.sh \
#     -u ubuntu -i 203.0.113.10 -k ~/.ssh/vps_key \
#     --registry ghcr.io/your-org/little-eye \
#     --registry-user your-user \
#     --registry-pass-env GHCR_TOKEN

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

usage() {
  sed -n '2,36p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

vps_user=""
vps_ip=""
vps_key=""
vps_port="22"
remote_dir="/opt/little-eye"
image_registry=""
image_tag="latest"
env_file=""
registry_user=""
registry_pass_env=""
skip_demo_apps="false"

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
    --remote-dir)
      remote_dir="${2:?Missing value for $1}"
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
    --env-file)
      env_file="${2:?Missing value for $1}"
      shift 2
      ;;
    --registry-user)
      registry_user="${2:?Missing value for $1}"
      shift 2
      ;;
    --registry-pass-env)
      registry_pass_env="${2:?Missing value for $1}"
      shift 2
      ;;
    --skip-demo-apps)
      skip_demo_apps="true"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Error: Unknown argument '$1'." >&2
      echo "Run '$0 --help' for usage." >&2
      exit 1
      ;;
  esac
done

if [[ -z "${vps_user}" ]] || [[ -z "${vps_ip}" ]] || [[ -z "${vps_key}" ]]; then
  echo "Error: --user, --ip, and --key are required." >&2
  echo "Run '$0 --help' for usage." >&2
  exit 1
fi

if [[ -z "${env_file}" ]] && [[ -z "${image_registry}" ]] && [[ -f "${REPO_ROOT}/examples/vps/.env" ]]; then
  env_file="${REPO_ROOT}/examples/vps/.env"
fi

export VPS_USER="${vps_user}"
export VPS_IP="${vps_ip}"
export VPS_KEY="${vps_key}"
export VPS_PORT="${vps_port}"
export VPS_REMOTE_DIR="${remote_dir}"
export VPS_IMAGE_REGISTRY="${image_registry}"
export VPS_IMAGE_TAG="${image_tag}"
export VPS_ENV_FILE="${env_file}"
export VPS_REGISTRY_USER="${registry_user}"
export VPS_REGISTRY_PASS_ENV="${registry_pass_env}"
export VPS_SKIP_DEMO_APPS="${skip_demo_apps}"

log_info "Starting VPS test deployment to ${VPS_USER}@${VPS_IP}:${VPS_PORT} (${VPS_REMOTE_DIR})..."

"${REPO_ROOT}/scripts/subs/vps/check_remote_prereqs.sh"
"${REPO_ROOT}/scripts/subs/vps/sync_compose_files.sh"
"${REPO_ROOT}/scripts/subs/vps/prepare_remote_env.sh"
"${REPO_ROOT}/scripts/subs/vps/ensure_remote_network.sh"
"${REPO_ROOT}/scripts/subs/vps/login_remote_registry.sh"
"${REPO_ROOT}/scripts/subs/vps/pull_remote_images.sh"
"${REPO_ROOT}/scripts/subs/vps/start_remote_stacks.sh"
"${REPO_ROOT}/scripts/subs/vps/verify_remote_deployment.sh"
