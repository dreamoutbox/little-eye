#!/usr/bin/env bash
# Applies the local kind dev dependencies (ClickHouse, Kafka, Secret) and LittleEye CR.
#
# Usage:
#   ./scripts/subs/k8s/apply_kind_example.sh
#
# Example:
#   ./scripts/subs/k8s/apply_kind_example.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

readonly EXAMPLE_DIR="${REPO_ROOT}/kubernetes-examples/kind"
readonly NAMESPACE="little-eye"
readonly CLICKHOUSE_NAMESPACE="clickhouse"
readonly KAFKA_NAMESPACE="kafka"

log_info "Applying namespace, secrets, ClickHouse, and Kafka dev manifests..."
kubectl apply -f "${EXAMPLE_DIR}/namespace.yaml"
kubectl apply -f "${EXAMPLE_DIR}/secrets.yaml"
kubectl apply -f "${EXAMPLE_DIR}/clickhouse.yaml"
kubectl apply -f "${EXAMPLE_DIR}/kafka.yaml"

log_info "Waiting for dev ClickHouse and Kafka deployments to become ready..."
kubectl -n "${CLICKHOUSE_NAMESPACE}" rollout status deployment/clickhouse --timeout=180s
kubectl -n "${KAFKA_NAMESPACE}" rollout status deployment/kafka --timeout=180s

log_info "Applying LittleEye dev custom resource..."
kubectl apply -f "${EXAMPLE_DIR}/littleeye-dev.yaml"

log_info "Waiting for LittleEye CR 'dev' to reach Ready condition..."
kubectl -n "${NAMESPACE}" wait littleeye/dev --for=condition=Ready --timeout=240s
log_info "LittleEye dev stack is Ready."
