#!/usr/bin/env bash
# Brings up the 3-node ClickHouse Keeper ensemble and ClickHouse Server cluster.
# Generates topology files automatically for the requested or persisted node count (default: 3).
#
# Usage:
#   ./scripts/compose-up.sh [--nodes N]
#
# Examples:
#   ./scripts/compose-up.sh
#   ./scripts/compose-up.sh --nodes 3
#   ./scripts/compose-up.sh --nodes 5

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

target_nodes=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --nodes)
      target_nodes="${2:-}"
      shift 2
      ;;
    -h|--help)
      echo "Usage: $0 [--nodes N]"
      exit 0
      ;;
    *)
      echo "Error: Unknown argument '$1'. Usage: $0 [--nodes N]" >&2
      exit 1
      ;;
  esac
done

if [[ -z "${target_nodes}" ]]; then
  target_nodes="$(get_node_count "${PROJECT_ROOT}")"
fi

validate_positive_int "${target_nodes}" "nodes"

"${PROJECT_ROOT}/scripts/subs/generate/sync_topology_files.sh" "${target_nodes}"

log_info "Starting ClickHouse Keeper ensemble, RustFS S3, and ${target_nodes} ClickHouse node(s)..."
run_compose "${PROJECT_ROOT}" up -d --wait --remove-orphans

"${PROJECT_ROOT}/scripts/subs/generate/cleanup_stale_node_configs.sh" "${target_nodes}"
"${PROJECT_ROOT}/scripts/subs/cluster/reload_nodes_config.sh" "${target_nodes}"
"${PROJECT_ROOT}/scripts/subs/backup/ensure_s3_bucket.sh"

log_info "Cluster '${CLUSTER_NAME}' is up with ${target_nodes} replica(s):"
for ((i = 1; i <= target_nodes; i++)); do
  http_port=$((HTTP_PORT_BASE + i - 1))
  native_port=$((NATIVE_PORT_BASE + i - 1))
  echo "  - clickhouse-node-${i}: HTTP http://localhost:${http_port} | Native localhost:${native_port}"
done
echo "  - rustfs: S3 API http://localhost:${RUSTFS_API_PORT} | Console http://localhost:${RUSTFS_CONSOLE_PORT} (bucket: ${RUSTFS_BUCKET})"
