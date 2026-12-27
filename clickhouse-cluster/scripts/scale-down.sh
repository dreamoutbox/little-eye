#!/usr/bin/env bash
# Scales down the ClickHouse cluster by removing highest-numbered replica node(s).
# Reloads cluster.xml on remaining nodes first, then stops removed containers.
#
# Usage:
#   ./scripts/scale-down.sh [remove_count] [--purge-volumes]
#   ./scripts/scale-down.sh --to <target_node_count> [--purge-volumes]
#
# Examples:
#   ./scripts/scale-down.sh                         # Remove 1 node (e.g. 4 -> 3)
#   ./scripts/scale-down.sh 2                       # Remove 2 nodes (e.g. 5 -> 3)
#   ./scripts/scale-down.sh --to 2                  # Scale down to 2 total nodes
#   ./scripts/scale-down.sh 1 --purge-volumes       # Remove 1 node and delete its data volume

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

readonly MIN_NODE_COUNT="1"
current_count="$(get_node_count "${PROJECT_ROOT}")"
validate_positive_int "${current_count}" "current node count"

target_count=""
remove_count=""
purge_volumes="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --to)
      if [[ -n "${remove_count}" ]]; then
        echo "Error: Cannot combine remove_count with --to." >&2
        exit 1
      fi
      target_count="${2:-}"
      validate_positive_int "${target_count}" "target node count"
      shift 2
      ;;
    --purge-volumes)
      purge_volumes="true"
      shift
      ;;
    -h|--help)
      echo "Usage: $0 [remove_count | --to N] [--purge-volumes]"
      exit 0
      ;;
    *)
      if [[ -n "${target_count}" ]] || [[ -n "${remove_count}" ]]; then
        echo "Error: Unexpected argument '$1'. Usage: $0 [remove_count | --to N] [--purge-volumes]" >&2
        exit 1
      fi
      remove_count="$1"
      validate_positive_int "${remove_count}" "remove_count"
      shift
      ;;
  esac
done

if [[ -z "${target_count}" ]]; then
  remove_count="${remove_count:-1}"
  target_count=$((current_count - remove_count))
fi

if ((target_count < MIN_NODE_COUNT)); then
  echo "Error: Cannot scale below ${MIN_NODE_COUNT} node (requested ${target_count} from ${current_count})." >&2
  exit 1
fi

if ((target_count >= current_count)); then
  echo "Error: Target node count (${target_count}) must be less than current count (${current_count}). Use scale-out.sh to add nodes." >&2
  exit 1
fi

log_info "Scaling down cluster '${CLUSTER_NAME}': ${current_count} -> ${target_count} node(s)..."
"${PROJECT_ROOT}/scripts/subs/generate/sync_topology_files.sh" "${target_count}"

# Reload remaining nodes first so they stop routing cluster queries to removed replicas.
"${PROJECT_ROOT}/scripts/subs/cluster/reload_nodes_config.sh" "${target_count}"

run_compose "${PROJECT_ROOT}" up -d --remove-orphans
"${PROJECT_ROOT}/scripts/subs/generate/cleanup_stale_node_configs.sh" "${target_count}"

if [[ "${purge_volumes}" == "true" ]]; then
  "${PROJECT_ROOT}/scripts/subs/cluster/purge_node_volumes.sh" "$((target_count + 1))" "${current_count}"
fi

log_info "Scale-down complete (${target_count} active replica(s))."
log_info "Note: If permanently retiring ReplicatedMergeTree replicas, clean Keeper metadata with: SYSTEM DROP REPLICA '<replica_name>' FROM DATABASE <db>;"
