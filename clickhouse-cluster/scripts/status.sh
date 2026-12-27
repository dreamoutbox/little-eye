#!/usr/bin/env bash
# Displays container status, active ClickHouse cluster topology, and Keeper connectivity.
#
# Usage:
#   ./scripts/status.sh
#
# Example:
#   ./scripts/status.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=./shared/run_compose.sh
source "${PROJECT_ROOT}/scripts/shared/run_compose.sh"
# shellcheck source=./shared/get_node_count.sh
source "${PROJECT_ROOT}/scripts/shared/get_node_count.sh"
# shellcheck source=./shared/run_node_query.sh
source "${PROJECT_ROOT}/scripts/shared/run_node_query.sh"

load_env "${PROJECT_ROOT}"

current_count="$(get_node_count "${PROJECT_ROOT}")"
echo "Cluster: ${CLUSTER_NAME} | Configured replicas: ${current_count}"
echo ""
echo "=== Containers ==="
run_compose "${PROJECT_ROOT}" ps

echo ""
echo "=== system.clusters (${CLUSTER_NAME}) ==="
run_node_query "${PROJECT_ROOT}" 1 \
  "SELECT cluster, shard_num, replica_num, host_name, port, is_local FROM system.clusters WHERE cluster = '${CLUSTER_NAME}' ORDER BY shard_num, replica_num" \
  "PrettyCompact"

echo ""
echo "=== ClickHouse Keeper root ==="
run_node_query "${PROJECT_ROOT}" 1 \
  "SELECT name, path FROM system.zookeeper WHERE path = '/' ORDER BY name" \
  "PrettyCompact"
