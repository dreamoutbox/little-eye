#!/usr/bin/env bash
# Shared helper: reads the current persisted node count or returns DEFAULT_NODE_COUNT.
#
# Usage (sourced by cluster scripts):
#   source "${PROJECT_ROOT}/scripts/shared/get_node_count.sh"
#   current_nodes="$(get_node_count "${PROJECT_ROOT}")"

# Prints the current cluster node count from generated/.node-count or DEFAULT_NODE_COUNT.
# Params:
#   $1 - project_root: path to the clickhouse-cluster directory
get_node_count() {
  local project_root="${1:?project_root is required}"
  local state_file="${project_root}/generated/.node-count"

  if [[ -f "${state_file}" ]]; then
    tr -d '[:space:]' < "${state_file}"
    return 0
  fi

  echo "${DEFAULT_NODE_COUNT:-3}"
}
