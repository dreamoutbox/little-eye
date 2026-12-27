#!/usr/bin/env bash
# Port-forwards LittleEye dev services in namespace little-eye to localhost ports
# matching local frontend defaults (dashboard:3000, ingest:3001, api:3002, demo-apps:5174).
#
# Usage:
#   ./scripts/k8s-kind-port-forward.sh
#
# Example:
#   ./scripts/k8s-kind-port-forward.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

readonly NAMESPACE="${LITTLE_EYE_NAMESPACE:-little-eye}"
readonly INSTANCE="${LITTLE_EYE_INSTANCE:-dev}"

pids=()
cleanup() {
  for pid in "${pids[@]}"; do
    kill "${pid}" >/dev/null 2>&1 || true
  done
}
trap cleanup EXIT INT TERM

kubectl -n "${NAMESPACE}" port-forward "svc/${INSTANCE}-dashboard" 3000:3000 >/dev/null 2>&1 &
pids+=("$!")
kubectl -n "${NAMESPACE}" port-forward "svc/${INSTANCE}-ingest-server" 3001:3001 >/dev/null 2>&1 &
pids+=("$!")
kubectl -n "${NAMESPACE}" port-forward "svc/${INSTANCE}-api-server" 3002:3002 >/dev/null 2>&1 &
pids+=("$!")
kubectl -n "${NAMESPACE}" port-forward "svc/${INSTANCE}-demo-apps" 5174:5174 >/dev/null 2>&1 &
pids+=("$!")

log_info "Port forwarding active (Ctrl+C to stop):"
log_info "  dashboard     -> http://localhost:3000"
log_info "  ingest-server -> http://localhost:3001"
log_info "  api-server    -> http://localhost:3002"
log_info "  demo-apps     -> http://localhost:5174/react-todo , http://localhost:5174/static-todo"

wait
