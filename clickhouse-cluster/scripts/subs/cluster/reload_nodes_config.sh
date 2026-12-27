#!/usr/bin/env bash
# Runs SYSTEM RELOAD CONFIG on ClickHouse nodes 1..N so they pick up updated cluster.xml.
#
# Usage:
#   ./scripts/subs/cluster/reload_nodes_config.sh <node_count>
#
# Example:
#   ./scripts/subs/cluster/reload_nodes_config.sh 4

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=../../shared/run_compose.sh
source "${PROJECT_ROOT}/scripts/shared/run_compose.sh"
# shellcheck source=../../shared/run_node_query.sh
source "${PROJECT_ROOT}/scripts/shared/run_node_query.sh"
# shellcheck source=../../shared/validate_positive_int.sh
source "${PROJECT_ROOT}/scripts/shared/validate_positive_int.sh"
# shellcheck source=../../shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

load_env "${PROJECT_ROOT}"

node_count="${1:-}"
validate_positive_int "${node_count}" "node_count"

for ((i = 1; i <= node_count; i++)); do
  log_info "Reloading ClickHouse config on clickhouse-node-${i}..."
  run_node_query "${PROJECT_ROOT}" "${i}" "SYSTEM RELOAD CONFIG"
done
