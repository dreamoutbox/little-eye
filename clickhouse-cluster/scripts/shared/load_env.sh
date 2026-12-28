#!/usr/bin/env bash
# Shared helper: loads .env (if present) and exports cluster configuration defaults.
#
# Usage (sourced by cluster scripts):
#   source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
#   load_env "${PROJECT_ROOT}"

# Loads project environment variables and applies defaults for unset keys.
# Params:
#   $1 - project_root: path to the clickhouse-cluster directory
load_env() {
  local project_root="${1:?project_root is required}"
  local env_file="${project_root}/.env"

  if [[ -f "${env_file}" ]]; then
    set -a
    # shellcheck disable=SC1090
    source "${env_file}"
    set +a
  fi

  export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-clickhouse-cluster}"
  export CLICKHOUSE_IMAGE="${CLICKHOUSE_IMAGE:-clickhouse/clickhouse-server:24.8}"
  export CLICKHOUSE_KEEPER_IMAGE="${CLICKHOUSE_KEEPER_IMAGE:-clickhouse/clickhouse-keeper:24.8}"
  export CLUSTER_NAME="${CLUSTER_NAME:-ch_cluster}"
  export DEFAULT_NODE_COUNT="${DEFAULT_NODE_COUNT:-3}"
  export HTTP_PORT_BASE="${HTTP_PORT_BASE:-8123}"
  export NATIVE_PORT_BASE="${NATIVE_PORT_BASE:-9000}"
  export CLICKHOUSE_DB="${CLICKHOUSE_DB:-default}"
  export CLICKHOUSE_USER="${CLICKHOUSE_USER:-default}"
  export CLICKHOUSE_PASSWORD="${CLICKHOUSE_PASSWORD:-}"
  export CLICKHOUSE_CLUSTER_SECRET="${CLICKHOUSE_CLUSTER_SECRET:-ch_cluster_local_secret}"

  export RUSTFS_IMAGE="${RUSTFS_IMAGE:-rustfs/rustfs:latest}"
  export RUSTFS_API_PORT="${RUSTFS_API_PORT:-9100}"
  export RUSTFS_CONSOLE_PORT="${RUSTFS_CONSOLE_PORT:-9101}"
  export RUSTFS_ACCESS_KEY="${RUSTFS_ACCESS_KEY:-rustfsadmin}"
  export RUSTFS_SECRET_KEY="${RUSTFS_SECRET_KEY:-rustfsadmin}"
  export RUSTFS_BUCKET="${RUSTFS_BUCKET:-clickhouse-backups}"

  export BACKUP_S3_PREFIX="${BACKUP_S3_PREFIX:-backups}"
  export BACKUP_S3_REGION="${BACKUP_S3_REGION:-us-east-1}"
}
