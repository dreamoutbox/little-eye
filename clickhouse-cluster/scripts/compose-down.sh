#!/usr/bin/env bash
# Stops and removes the ClickHouse cluster containers and network.
# Optionally removes Docker volumes (-v|--volumes) and resets generated topology files (--reset).
#
# Usage:
#   ./scripts/compose-down.sh [-v|--volumes] [--reset]
#
# Examples:
#   ./scripts/compose-down.sh
#   ./scripts/compose-down.sh -v
#   ./scripts/compose-down.sh --volumes --reset

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=./shared/run_compose.sh
source "${PROJECT_ROOT}/scripts/shared/run_compose.sh"
# shellcheck source=./shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

load_env "${PROJECT_ROOT}"

down_args=(down --remove-orphans)
reset_generated="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    -v|--volumes)
      down_args+=(-v)
      shift
      ;;
    --reset)
      reset_generated="true"
      shift
      ;;
    -h|--help)
      echo "Usage: $0 [-v|--volumes] [--reset]"
      exit 0
      ;;
    *)
      echo "Error: Unknown argument '$1'. Usage: $0 [-v|--volumes] [--reset]" >&2
      exit 1
      ;;
  esac
done

log_info "Stopping ClickHouse cluster..."
run_compose "${PROJECT_ROOT}" "${down_args[@]}"

if [[ "${reset_generated}" == "true" ]]; then
  rm -rf "${PROJECT_ROOT}/generated"
  log_info "Removed ./generated directory; next compose-up will start with ${DEFAULT_NODE_COUNT} node(s)."
fi

log_info "Cluster is down."
