#!/usr/bin/env bash
# Brings up the dev stack connected to an existing external ClickHouse cluster
# (disabling single-node clickhouse from docker-compose.base.yml).
# Builds missing images automatically (or rebuilds all with --build), initializes the
# replicated ClickHouse schema and Kafka topic, then starts application services.
#
# Usage:
#   ./scripts/dev-cluster-up.sh [--build]
#
# Examples:
#   ./scripts/dev-cluster-up.sh
#   ./scripts/dev-cluster-up.sh --build
#   CLICKHOUSE_URL=http://clickhouse-node-2:8123 ./scripts/dev-cluster-up.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/run_dev_cluster_compose.sh
source "${REPO_ROOT}/scripts/shared/run_dev_cluster_compose.sh"
# shellcheck source=./shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

rebuild_images="false"
for arg in "$@"; do
  case "${arg}" in
    --build)
      rebuild_images="true"
      ;;
    -h|--help)
      echo "Usage: $0 [--build]"
      exit 0
      ;;
    *)
      echo "Error: Unknown argument '${arg}'. Usage: $0 [--build]" >&2
      exit 1
      ;;
  esac
done

"${REPO_ROOT}/scripts/subs/clickhouse/check_cluster_network.sh"

if [[ "${rebuild_images}" == "true" ]]; then
  "${REPO_ROOT}/scripts/build-images.sh"
else
  "${REPO_ROOT}/scripts/subs/build/ensure_images.sh"
fi

"${REPO_ROOT}/scripts/subs/clickhouse/init_cluster_schema.sh"

log_info "Starting Kafka infrastructure (Kafka, Kafka UI)..."
run_dev_cluster_compose "${REPO_ROOT}" up -d --wait kafka kafka-ui

log_info "Ensuring trace-events Kafka topic exists..."
"${REPO_ROOT}/scripts/subs/kafka/create_topic.sh"

log_info "Starting application services against external ClickHouse cluster..."
run_dev_cluster_compose "${REPO_ROOT}" up -d --wait --remove-orphans
log_info "Cluster dev stack is up."
