#!/usr/bin/env bash
# Verifies that the external ClickHouse cluster Docker network exists before starting services.
#
# Usage:
#   ./scripts/subs/clickhouse/check_cluster_network.sh
#   CLICKHOUSE_CLUSTER_NETWORK=my_net ./scripts/subs/clickhouse/check_cluster_network.sh

set -euo pipefail

readonly DEFAULT_CLUSTER_NETWORK="clickhouse-cluster_clickhouse_net"
cluster_network="${CLICKHOUSE_CLUSTER_NETWORK:-${DEFAULT_CLUSTER_NETWORK}}"

if ! docker network inspect "${cluster_network}" >/dev/null 2>&1; then
  echo "Error: External ClickHouse cluster network '${cluster_network}' not found." >&2
  echo "Start the ClickHouse cluster first (e.g. ./clickhouse-cluster/scripts/compose-up.sh)," >&2
  echo "or set CLICKHOUSE_CLUSTER_NETWORK to the existing cluster network name." >&2
  exit 1
fi
