#!/usr/bin/env bash
# Scales out the ClickHouse cluster by adding replica nodes without restarting existing nodes.
# Updates cluster.xml and live-reloads configuration across all nodes.
#
# Usage:
#   ./scripts/scale-out.sh [add_count]
#   ./scripts/scale-out.sh --to <target_node_count>
#
# Examples:
#   ./scripts/scale-out.sh           # Add 1 node (e.g. 3 -> 4)
#   ./scripts/scale-out.sh 2         # Add 2 nodes (e.g. 3 -> 5)
#   ./scripts/scale-out.sh --to 6    # Scale out to 6 total nodes

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=./shared/run_compose.sh
source "${PROJECT_ROOT}/scripts/shared/run_compose.sh"
# shellcheck source=./shared/get_node_count.sh
source "${PROJECT_ROOT}/scripts/shared/get_node_count.sh"
# shellcheck source=./shared/validate_positive_int.sh
source "${PROJECT_ROOT}/scripts/shared/validate_positive_int.sh"
# shellcheck source=./shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

load_env "${PROJECT_ROOT}"

current_count="$(get_node_count "${PROJECT_ROOT}")"
validate_positive_int "${current_count}" "current node count"

target_count=""
add_count="1"

case "${1:-}" in
  "")
    target_count=$((current_count + add_count))
    ;;
  --to)
    target_count="${2:-}"
    validate_positive_int "${target_count}" "target node count"
    if [[ $# -gt 2 ]]; then
      echo "Error: Unexpected argument '$3'. Usage: $0 [add_count | --to N]" >&2
      exit 1
    fi
    ;;
  -h|--help)
    echo "Usage: $0 [add_count | --to N]"
    exit 0
    ;;
  *)
    add_count="$1"
    validate_positive_int "${add_count}" "add_count"
    if [[ $# -gt 1 ]]; then
      echo "Error: Unexpected argument '$2'. Usage: $0 [add_count | --to N]" >&2
      exit 1
    fi
    target_count=$((current_count + add_count))
    ;;
esac

if ((target_count <= current_count)); then
  echo "Error: Target node count (${target_count}) must be greater than current count (${current_count}). Use scale-down.sh to reduce nodes." >&2
  exit 1
fi

log_info "Scaling out cluster '${CLUSTER_NAME}': ${current_count} -> ${target_count} node(s)..."
"${PROJECT_ROOT}/scripts/subs/generate/sync_topology_files.sh" "${target_count}"

run_compose "${PROJECT_ROOT}" up -d --wait --remove-orphans
"${PROJECT_ROOT}/scripts/subs/cluster/reload_nodes_config.sh" "${target_count}"

log_info "Scale-out complete (${target_count} total replicas). Newly added node(s):"
for ((i = current_count + 1; i <= target_count; i++)); do
  http_port=$((HTTP_PORT_BASE + i - 1))
  native_port=$((NATIVE_PORT_BASE + i - 1))
  echo "  - clickhouse-node-${i}: HTTP http://localhost:${http_port} | Native localhost:${native_port}"
done
