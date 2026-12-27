#!/usr/bin/env bash
# Removes Docker data volumes for scaled-down ClickHouse node indices in [from_index..to_index].
#
# Usage:
#   ./scripts/subs/cluster/purge_node_volumes.sh <from_index> <to_index>
#
# Example:
#   ./scripts/subs/cluster/purge_node_volumes.sh 4 5

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=../../shared/validate_positive_int.sh
source "${PROJECT_ROOT}/scripts/shared/validate_positive_int.sh"
# shellcheck source=../../shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

load_env "${PROJECT_ROOT}"

from_index="${1:-}"
to_index="${2:-}"

validate_positive_int "${from_index}" "from_index"
validate_positive_int "${to_index}" "to_index"

if ((from_index > to_index)); then
  echo "Error: from_index (${from_index}) must be <= to_index (${to_index})." >&2
  exit 1
fi

for ((i = from_index; i <= to_index; i++)); do
  volume_name="${COMPOSE_PROJECT_NAME}_clickhouse_node_${i}_data"
  if docker volume inspect "${volume_name}" >/dev/null 2>&1; then
    docker volume rm "${volume_name}" >/dev/null
    log_info "Removed volume: ${volume_name}"
  else
    log_info "Volume not found (skipping): ${volume_name}"
  fi
done
