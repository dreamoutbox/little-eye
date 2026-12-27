#!/usr/bin/env bash
# Brings up the single-node local dev stack (ClickHouse, Kafka, backend services, dashboard, demo apps).
# Builds missing images automatically (or rebuilds all with --build) and initializes the Kafka topic
# before starting application services.
#
# Usage:
#   ./scripts/dev-up.sh [--build]
#
# Examples:
#   ./scripts/dev-up.sh
#   ./scripts/dev-up.sh --build

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/run_dev_compose.sh
source "${REPO_ROOT}/scripts/shared/run_dev_compose.sh"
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

if [[ "${rebuild_images}" == "true" ]]; then
  "${REPO_ROOT}/scripts/build-images.sh"
else
  "${REPO_ROOT}/scripts/subs/build/ensure_images.sh"
fi

log_info "Starting base infrastructure (ClickHouse, Kafka, Kafka UI)..."
run_dev_compose "${REPO_ROOT}" up -d --wait clickhouse kafka kafka-ui

log_info "Ensuring trace-events Kafka topic exists..."
"${REPO_ROOT}/scripts/subs/kafka/create_topic.sh"

log_info "Starting application services..."
run_dev_compose "${REPO_ROOT}" up -d --wait --remove-orphans
log_info "Local dev stack is up."
