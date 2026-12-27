#!/usr/bin/env bash
# Shared helper: runs docker compose against both base keeper and generated node files.
#
# Usage (sourced by cluster scripts):
#   source "${PROJECT_ROOT}/scripts/shared/run_compose.sh"
#   run_compose "${PROJECT_ROOT}" up -d --wait

# Executes docker compose with consistent project directory, name, and compose files.
# Params:
#   $1     - project_root: path to the clickhouse-cluster directory
#   $2..$N - compose_args: arguments forwarded to docker compose
run_compose() {
  local project_root="${1:?project_root is required}"
  shift

  local base_compose="${project_root}/docker-compose.yml"
  local nodes_compose="${project_root}/generated/docker-compose.nodes.yml"

  local compose_args=(
    --project-directory "${project_root}"
    -p "${COMPOSE_PROJECT_NAME}"
    -f "${base_compose}"
  )

  if [[ -f "${nodes_compose}" ]]; then
    compose_args+=(-f "${nodes_compose}")
  fi

  docker compose "${compose_args[@]}" "$@"
}
