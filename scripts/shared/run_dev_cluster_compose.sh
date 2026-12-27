#!/usr/bin/env bash
# Shared helper: runs docker compose across the external ClickHouse cluster dev stack files.
#
# Usage (sourced by entrypoint scripts):
#   source "${REPO_ROOT}/scripts/shared/run_dev_cluster_compose.sh"
#   run_dev_cluster_compose "${REPO_ROOT}" up -d --wait

# Executes docker compose with the base, dev-cluster, dashboard, and demo-apps files.
# Params:
#   $1     - repo_root: path to the repository root
#   $2..$N - compose_args: arguments forwarded to docker compose
run_dev_cluster_compose() {
  local repo_root="${1:?repo_root is required}"
  shift

  docker compose \
    -f "${repo_root}/docker/docker-compose.base.yml" \
    -f "${repo_root}/docker/docker-compose.dev-cluster.yml" \
    -f "${repo_root}/docker/docker-compose.dashboard.yml" \
    -f "${repo_root}/docker/docker-compose.demo-apps.yml" \
    "$@"
}
