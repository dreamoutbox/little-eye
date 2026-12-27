#!/usr/bin/env bash
# Generates docker-compose.nodes.yml defining N ClickHouse Server replica services.
#
# Usage:
#   ./scripts/subs/generate/generate_nodes_compose.sh <node_count> <output_file>
#
# Example:
#   ./scripts/subs/generate/generate_nodes_compose.sh 3 ./generated/docker-compose.nodes.yml

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=../../shared/validate_positive_int.sh
source "${PROJECT_ROOT}/scripts/shared/validate_positive_int.sh"

load_env "${PROJECT_ROOT}"

node_count="${1:-}"
output_file="${2:-}"

if [[ -z "${output_file}" ]]; then
  echo "Usage: $0 <node_count> <output_file>" >&2
  exit 1
fi

validate_positive_int "${node_count}" "node_count"

temp_file="${output_file}.tmp"
mkdir -p "$(dirname "${output_file}")"

{
  echo "services:"

  for ((i = 1; i <= node_count; i++)); do
    http_port=$((HTTP_PORT_BASE + i - 1))
    native_port=$((NATIVE_PORT_BASE + i - 1))

    cat <<EOF
  clickhouse-node-${i}:
    image: \${CLICKHOUSE_IMAGE:-clickhouse/clickhouse-server:24.8}
    hostname: clickhouse-node-${i}
    ports:
      - "${http_port}:8123"
      - "${native_port}:9000"
    environment:
      CLICKHOUSE_DB: \${CLICKHOUSE_DB:-default}
      CLICKHOUSE_USER: \${CLICKHOUSE_USER:-default}
      CLICKHOUSE_PASSWORD: \${CLICKHOUSE_PASSWORD:-}
      CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT: 1
      CLICKHOUSE_CLUSTER_SECRET: \${CLICKHOUSE_CLUSTER_SECRET:-ch_cluster_local_secret}
    volumes:
      - clickhouse_node_${i}_data:/var/lib/clickhouse
      - ./generated/config/node-${i}:/etc/clickhouse-server/config.d:ro
      - ./scripts/container/server-healthcheck.sh:/usr/local/bin/server-healthcheck.sh:ro
    depends_on:
      clickhouse-keeper-1:
        condition: service_healthy
      clickhouse-keeper-2:
        condition: service_healthy
      clickhouse-keeper-3:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "/usr/local/bin/server-healthcheck.sh"]
      interval: 5s
      timeout: 5s
      retries: 15
      start_period: 15s
    ulimits:
      nofile:
        soft: 262144
        hard: 262144
    networks:
      - clickhouse_net

EOF
  done

  echo "volumes:"
  for ((i = 1; i <= node_count; i++)); do
    echo "  clickhouse_node_${i}_data:"
  done
} > "${temp_file}"

mv "${temp_file}" "${output_file}"
