#!/usr/bin/env bash
# Provisions k3s and Helm on a target VPS over SSH, fetches the cluster kubeconfig,
# and test-deploys the little-eye operator and kubernetes-examples/vps/ stack using
# pre-built container images from a container registry.
#
# Usage:
#   ./scripts/vps-k8s-test-deploy.sh --user <user> --ip <ip> --key <private-key> [options]
#
# Required arguments:
#   -u, --user <user>               SSH username on the VPS
#   -i, --ip <ip-or-host>           VPS public IP address or hostname
#   -k, --key <path>                Path to the SSH private key file
#
# Optional arguments:
#   -p, --port <port>               SSH port (default: 22)
#   -v, --k3s-version <version>     k3s version to install (e.g. v1.31.2+k3s1; default: latest stable)
#       --remote-dir <dir>          Staging directory on the VPS (default: /opt/little-eye-k8s)
#       --registry <prefix>         Image registry prefix (default: ghcr.io/dreamoutbox/little-eye)
#       --tag <tag>                 Image tag for operator and workloads (default: latest)
#       --registry-user <user>      Registry username for k3s private registry auth
#       --registry-pass-env <var>   Local env var name holding the registry token/password
#       --kubeconfig-out <path>     Local path to write kubeconfig (default: ./kubeconfig-<ip>.yaml)
#       --skip-demo-apps            Disable demoApps in the deployed LittleEye CR
#   -h, --help                      Show this help message
#
# Examples:
#   ./scripts/vps-k8s-test-deploy.sh \
#     --user root \
#     --ip 203.0.113.10 \
#     --key ~/.ssh/id_ed25519
#
#   GHCR_TOKEN=ghp_xxx ./scripts/vps-k8s-test-deploy.sh \
#     -u ubuntu -i 203.0.113.10 -k ~/.ssh/vps_key \
#     -v v1.31.2+k3s1 \
#     --tag 1.0.1 \
#     --registry-user your-user \
#     --registry-pass-env GHCR_TOKEN

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

usage() {
  sed -n '2,37p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

vps_user=""
vps_ip=""
vps_key=""
vps_port="22"
k3s_version=""
remote_dir="/opt/little-eye-k8s"
image_registry="ghcr.io/dreamoutbox/little-eye"
image_tag="latest"
registry_user=""
registry_pass_env=""
kubeconfig_out=""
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
    -v|--k3s-version)
      k3s_version="${2:?Missing value for $1}"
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
    --registry-user)
      registry_user="${2:?Missing value for $1}"
      shift 2
      ;;
    --registry-pass-env)
      registry_pass_env="${2:?Missing value for $1}"
      shift 2
      ;;
    --kubeconfig-out)
      kubeconfig_out="${2:?Missing value for $1}"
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

if [[ -z "${kubeconfig_out}" ]]; then
  kubeconfig_out="./kubeconfig-${vps_ip}.yaml"
fi

export VPS_USER="${vps_user}"
export VPS_IP="${vps_ip}"
export VPS_KEY="${vps_key}"
export VPS_PORT="${vps_port}"
export VPS_K3S_VERSION="${k3s_version}"
export VPS_REMOTE_DIR="${remote_dir}"
export VPS_IMAGE_REGISTRY="${image_registry}"
export VPS_IMAGE_TAG="${image_tag}"
export VPS_REGISTRY_USER="${registry_user}"
export VPS_REGISTRY_PASS_ENV="${registry_pass_env}"
export VPS_K8S_KUBECONFIG="${kubeconfig_out}"
export VPS_SKIP_DEMO_APPS="${skip_demo_apps}"

log_info "Starting VPS Kubernetes setup and test deployment to ${VPS_USER}@${VPS_IP}:${VPS_PORT} (${VPS_REMOTE_DIR})..."

"${REPO_ROOT}/scripts/subs/vps-k8s/check_remote_ssh.sh"
"${REPO_ROOT}/scripts/subs/vps-k8s/disable_remote_swap.sh"
"${REPO_ROOT}/scripts/subs/vps-k8s/configure_remote_registry.sh"
"${REPO_ROOT}/scripts/subs/vps-k8s/install_remote_k3s.sh"
"${REPO_ROOT}/scripts/subs/vps-k8s/install_remote_helm.sh"
"${REPO_ROOT}/scripts/subs/vps-k8s/fetch_kubeconfig.sh"
"${REPO_ROOT}/scripts/subs/vps-k8s/sync_k8s_files.sh"
"${REPO_ROOT}/scripts/subs/vps-k8s/deploy_remote_operator.sh"
"${REPO_ROOT}/scripts/subs/vps-k8s/deploy_remote_stack.sh"
"${REPO_ROOT}/scripts/subs/vps-k8s/verify_remote_k8s_deployment.sh"
