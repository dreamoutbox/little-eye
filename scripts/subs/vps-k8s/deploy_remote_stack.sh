#!/usr/bin/env bash
# Deploys the single-node ClickHouse and Kafka dependencies plus the LittleEye
# VPS custom resource onto the target VPS k3s cluster and waits until Ready.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#   VPS_REMOTE_DIR=/opt/little-eye-k8s \
#   VPS_IMAGE_REGISTRY=ghcr.io/dreamoutbox/little-eye VPS_IMAGE_TAG=latest \
#     ./scripts/subs/vps-k8s/deploy_remote_stack.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/run_vps_sudo.sh
source "${REPO_ROOT}/scripts/shared/run_vps_sudo.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

remote_dir="${VPS_REMOTE_DIR:-/opt/little-eye-k8s}"
namespace="${LITTLE_EYE_NAMESPACE:-little-eye}"
clickhouse_namespace="${CLICKHOUSE_NAMESPACE:-clickhouse}"
kafka_namespace="${KAFKA_NAMESPACE:-kafka}"
instance_name="${LITTLE_EYE_INSTANCE:-vps}"
image_registry="${VPS_IMAGE_REGISTRY:-ghcr.io/dreamoutbox/little-eye}"
image_registry="${image_registry%/}"
image_tag="${VPS_IMAGE_TAG:-latest}"
skip_demo_apps="${VPS_SKIP_DEMO_APPS:-false}"

quoted_remote_dir="$(printf '%q' "${remote_dir}")"
quoted_namespace="$(printf '%q' "${namespace}")"
quoted_clickhouse_namespace="$(printf '%q' "${clickhouse_namespace}")"
quoted_kafka_namespace="$(printf '%q' "${kafka_namespace}")"
quoted_instance="$(printf '%q' "${instance_name}")"

log_info "Applying namespace, secrets, ClickHouse, and Kafka manifests..."
run_vps_sudo "
  set -euo pipefail
  k3s kubectl apply -f ${quoted_remote_dir}/kubernetes-examples/kind/namespace.yaml
  k3s kubectl apply -f ${quoted_remote_dir}/kubernetes-examples/kind/secrets.yaml
  k3s kubectl apply -f ${quoted_remote_dir}/kubernetes-examples/kind/clickhouse.yaml
  k3s kubectl apply -f ${quoted_remote_dir}/kubernetes-examples/kind/kafka.yaml
" < /dev/null

log_info "Waiting for ClickHouse and Kafka deployments to become ready..."
run_vps_sudo "
  set -euo pipefail
  k3s kubectl -n ${quoted_clickhouse_namespace} rollout status deployment/clickhouse --timeout=300s
  k3s kubectl -n ${quoted_kafka_namespace} rollout status deployment/kafka --timeout=300s
" < /dev/null

cr_template="${REPO_ROOT}/kubernetes-examples/vps/littleeye-vps.yaml"
if [[ ! -f "${cr_template}" ]]; then
  echo "Error: LittleEye VPS manifest not found: ${cr_template}" >&2
  exit 1
fi

log_info "Applying LittleEye CR '${instance_name}' (${image_registry}/*:${image_tag})..."
awk \
  -v registry="${image_registry}" \
  -v tag="${image_tag}" \
  -v skip_demo="${skip_demo_apps}" '
  BEGIN { update_next_tag = 0; in_demo_apps = 0 }
  /^  demoApps:/ { in_demo_apps = 1 }
  /^  [A-Za-z]/ && $0 !~ /^  demoApps:/ { in_demo_apps = 0 }
  in_demo_apps && skip_demo == "true" && /^    enabled:/ {
    print "    enabled: false"
    next
  }
  update_next_tag && /^      tag:/ {
    print "      tag: \"" tag "\""
    update_next_tag = 0
    next
  }
  { update_next_tag = 0 }
  /repository: ghcr\.io\/dreamoutbox\/little-eye\// {
    sub(/ghcr\.io\/dreamoutbox\/little-eye\//, registry "/")
    update_next_tag = 1
    print
    next
  }
  { print }
' "${cr_template}" \
  | run_vps_sudo 'k3s kubectl apply -f -'

log_info "Waiting for LittleEye CR '${instance_name}' to reach Ready condition..."
if ! run_vps_sudo "k3s kubectl -n ${quoted_namespace} wait littleeye/${quoted_instance} --for=condition=Ready --timeout=360s" < /dev/null; then
  echo "Error: LittleEye CR '${instance_name}' did not reach Ready within timeout. Collecting diagnostics:" >&2
  run_vps_sudo "
    k3s kubectl -n ${quoted_namespace} get littleeye ${quoted_instance} -o yaml || true
    k3s kubectl -n ${quoted_namespace} get pods,jobs,services || true
    k3s kubectl -n ${quoted_clickhouse_namespace} get pods || true
    k3s kubectl -n ${quoted_kafka_namespace} get pods || true
    k3s kubectl -n ${quoted_namespace} get events --sort-by=.lastTimestamp | tail -n 25 || true
  " < /dev/null >&2
  exit 1
fi

log_info "LittleEye CR '${instance_name}' is Ready."
