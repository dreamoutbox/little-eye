#!/usr/bin/env bash
# Verifies deployed Kubernetes workloads and HTTP health endpoints for the
# LittleEye stack on the target VPS k3s cluster and prints access instructions.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#   VPS_K8S_KUBECONFIG=./kubeconfig-203.0.113.10.yaml \
#     ./scripts/subs/vps-k8s/verify_remote_k8s_deployment.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/run_vps_sudo.sh
source "${REPO_ROOT}/scripts/shared/run_vps_sudo.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

namespace="${LITTLE_EYE_NAMESPACE:-little-eye}"
clickhouse_namespace="${CLICKHOUSE_NAMESPACE:-clickhouse}"
kafka_namespace="${KAFKA_NAMESPACE:-kafka}"
instance_name="${LITTLE_EYE_INSTANCE:-vps}"
skip_demo_apps="${VPS_SKIP_DEMO_APPS:-false}"
local_kubeconfig="${VPS_K8S_KUBECONFIG:-./kubeconfig-${VPS_IP}.yaml}"

quoted_namespace="$(printf '%q' "${namespace}")"
quoted_clickhouse_namespace="$(printf '%q' "${clickhouse_namespace}")"
quoted_kafka_namespace="$(printf '%q' "${kafka_namespace}")"
quoted_instance="$(printf '%q' "${instance_name}")"

check_service_http() {
  local service_suffix="$1"
  local port="$2"
  local path="$3"
  local svc_name="${instance_name}-${service_suffix}"
  local quoted_svc
  quoted_svc="$(printf '%q' "${svc_name}")"

  log_info "Checking HTTP endpoint on svc/${svc_name}:${port}${path}..."
  run_vps_sudo "
    set -euo pipefail
    cluster_ip=\$(k3s kubectl -n ${quoted_namespace} get svc ${quoted_svc} -o jsonpath='{.spec.clusterIP}')
    if [ -z \"\${cluster_ip}\" ] || [ \"\${cluster_ip}\" = 'None' ]; then
      echo 'Error: Service ${svc_name} has no ClusterIP.' >&2
      exit 1
    fi
    curl -fsS --max-time 10 --retry 5 --retry-delay 2 --retry-connrefused \"http://\${cluster_ip}:${port}${path}\" >/dev/null
  " < /dev/null
}

check_service_http "ingest-server" "3001" "/healthz"
check_service_http "api-server" "3002" "/healthz"
check_service_http "dashboard" "3000" "/"
if [[ "${skip_demo_apps}" != "true" ]]; then
  check_service_http "demo-apps" "5174" "/"
fi

log_info "Cluster workload status in namespaces '${namespace}', '${clickhouse_namespace}', '${kafka_namespace}':"
run_vps_sudo "
  k3s kubectl -n ${quoted_namespace} get littleeye ${quoted_instance}
  echo ''
  k3s kubectl -n ${quoted_namespace} get deployments,jobs,pods,services
  echo ''
  k3s kubectl -n ${quoted_clickhouse_namespace} get deployments,pods,services
  echo ''
  k3s kubectl -n ${quoted_kafka_namespace} get deployments,pods,services
" < /dev/null

log_info "VPS Kubernetes test deployment succeeded."
echo ""
echo "Kubeconfig:"
echo "  export KUBECONFIG=${local_kubeconfig}"
echo "  kubectl -n ${namespace} get pods,services,littleeye"
echo "  kubectl -n ${clickhouse_namespace} get pods,services"
echo "  kubectl -n ${kafka_namespace} get pods,services"
echo ""
echo "Port-forward services locally (requires TCP/6443 reachable on ${VPS_IP}):"
echo "  KUBECONFIG=${local_kubeconfig} LITTLE_EYE_INSTANCE=${instance_name} ./scripts/k8s-kind-port-forward.sh"
echo ""
echo "Local endpoints after port-forward:"
echo "  Dashboard:     http://localhost:3000  (API key: dev-api-key-change-me)"
echo "  Ingest API:    http://localhost:3001/healthz"
echo "  Query API:     http://localhost:3002/healthz"
if [[ "${skip_demo_apps}" != "true" ]]; then
  echo "  Demo Apps:     http://localhost:5174/react-todo/ , http://localhost:5174/static-todo/"
fi
