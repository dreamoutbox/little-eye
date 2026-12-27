#!/usr/bin/env bash
# Applies docker/clickhouse-cluster-init/01_schema.sql against the existing external
# ClickHouse cluster over its Docker network (idempotent).
#
# Usage:
#   ./scripts/subs/clickhouse/init_cluster_schema.sh
#
# Examples:
#   ./scripts/subs/clickhouse/init_cluster_schema.sh
#   CLICKHOUSE_CLUSTER_HOST=clickhouse-node-2 ./scripts/subs/clickhouse/init_cluster_schema.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

readonly DEFAULT_CLUSTER_NETWORK="clickhouse-cluster_clickhouse_net"
readonly DEFAULT_CLICKHOUSE_IMAGE="clickhouse/clickhouse-server:24.8"
readonly MAX_ATTEMPTS="15"
readonly RETRY_INTERVAL_SECONDS="2"

cluster_network="${CLICKHOUSE_CLUSTER_NETWORK:-${DEFAULT_CLUSTER_NETWORK}}"
clickhouse_image="${CLICKHOUSE_IMAGE:-${DEFAULT_CLICKHOUSE_IMAGE}}"
cluster_host="${CLICKHOUSE_CLUSTER_HOST:-clickhouse-node-1}"
cluster_port="${CLICKHOUSE_CLUSTER_NATIVE_PORT:-9000}"
cluster_user="${CLICKHOUSE_USER:-default}"
cluster_password="${CLICKHOUSE_PASSWORD:-}"
schema_file="${REPO_ROOT}/docker/clickhouse-cluster-init/01_schema.sql"

client_args=(
  --host "${cluster_host}"
  --port "${cluster_port}"
  --user "${cluster_user}"
)

if [[ -n "${cluster_password}" ]]; then
  client_args+=(--password "${cluster_password}")
fi

attempt=1
until docker run --rm --network "${cluster_network}" "${clickhouse_image}" \
  clickhouse-client "${client_args[@]}" --query "SELECT 1" >/dev/null 2>&1; do
  if ((attempt >= MAX_ATTEMPTS)); then
    echo "Error: ClickHouse cluster node '${cluster_host}:${cluster_port}' not reachable after ${MAX_ATTEMPTS} attempts." >&2
    exit 1
  fi
  log_info "Waiting for ClickHouse cluster node ${cluster_host}:${cluster_port} (${attempt}/${MAX_ATTEMPTS})..."
  sleep "${RETRY_INTERVAL_SECONDS}"
  attempt=$((attempt + 1))
done

log_info "Applying replicated schema to ${cluster_host}:${cluster_port}..."
docker run --rm -i --network "${cluster_network}" "${clickhouse_image}" \
  clickhouse-client "${client_args[@]}" --multiquery < "${schema_file}"
log_info "ClickHouse cluster schema initialized."
