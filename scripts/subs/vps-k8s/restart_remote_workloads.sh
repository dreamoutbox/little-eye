#!/usr/bin/env bash
# Restarts the specified LittleEye Kubernetes Deployments on the target VPS k3s
# cluster and waits for their rollouts to complete. Restarts the operator first
# when included so reconciliation updates propagate before app pods restart.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#     ./scripts/subs/vps-k8s/restart_remote_workloads.sh operator demo-apps

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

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

namespace="${LITTLE_EYE_NAMESPACE:-little-eye}"
instance_name="${LITTLE_EYE_INSTANCE:-vps}"
operator_namespace="${OPERATOR_NAMESPACE:-little-eye-system}"
operator_release="${OPERATOR_RELEASE:-little-eye-operator}"

quoted_namespace="$(printf '%q' "${namespace}")"
quoted_op_ns="$(printf '%q' "${operator_namespace}")"
quoted_op_selector="$(printf '%q' "app.kubernetes.io/name=little-eye-operator,app.kubernetes.io/instance=${operator_release}")"

restart_operator="false"
app_services=()
for service in "$@"; do
  if [[ "${service}" == "operator" ]]; then
    restart_operator="true"
  else
    app_services+=("${service}")
  fi
done

if [[ "${restart_operator}" == "true" ]]; then
  log_info "Restarting operator Deployment in namespace '${operator_namespace}'..."
  run_vps_sudo "
    set -euo pipefail
    k3s kubectl -n ${quoted_op_ns} rollout restart deployment -l ${quoted_op_selector}
    k3s kubectl -n ${quoted_op_ns} rollout status deployment -l ${quoted_op_selector} --timeout=180s
  " < /dev/null
fi

for service in "${app_services[@]}"; do
  deploy_name="${instance_name}-${service}"
  quoted_deploy="$(printf '%q' "${deploy_name}")"

  log_info "Restarting deployment/${deploy_name} in namespace '${namespace}'..."
  run_vps_sudo "
    set -euo pipefail
    if ! k3s kubectl -n ${quoted_namespace} get deployment ${quoted_deploy} >/dev/null 2>&1; then
      echo 'Skipping deployment/${deploy_name} (not found in namespace ${namespace}).'
      exit 0
    fi
    k3s kubectl -n ${quoted_namespace} rollout restart deployment/${quoted_deploy}
    k3s kubectl -n ${quoted_namespace} rollout status deployment/${quoted_deploy} --timeout=240s
  " < /dev/null
done

log_info "Hot-reload rollouts completed."
