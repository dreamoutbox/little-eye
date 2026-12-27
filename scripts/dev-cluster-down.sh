#!/usr/bin/env bash
# Stops and removes containers in the external-ClickHouse-cluster dev stack.
# Does not stop or modify the external ClickHouse cluster itself.
#
# Usage:
#   ./scripts/dev-cluster-down.sh [-v|--volumes]
#
# Examples:
#   ./scripts/dev-cluster-down.sh
#   ./scripts/dev-cluster-down.sh -v

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/run_dev_cluster_compose.sh
source "${REPO_ROOT}/scripts/shared/run_dev_cluster_compose.sh"
# shellcheck source=./shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

down_args=(down --remove-orphans)
for arg in "$@"; do
  case "${arg}" in
    -v|--volumes)
      down_args+=(-v)
      ;;
    -h|--help)
      echo "Usage: $0 [-v|--volumes]"
      exit 0
      ;;
    *)
      echo "Error: Unknown argument '${arg}'. Usage: $0 [-v|--volumes]" >&2
      exit 1
      ;;
  esac
done

log_info "Stopping cluster dev stack..."
run_dev_cluster_compose "${REPO_ROOT}" "${down_args[@]}"
log_info "Cluster dev stack is down (external ClickHouse cluster left untouched)."
