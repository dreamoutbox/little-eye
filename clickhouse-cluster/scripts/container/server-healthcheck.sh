#!/usr/bin/env bash
# Healthcheck script mounted into ClickHouse Server containers.
# Runs "SELECT 1" via clickhouse-client using configured credentials.
#
# Usage:
#   /usr/local/bin/server-healthcheck.sh

set -euo pipefail

user="${CLICKHOUSE_USER:-default}"
password="${CLICKHOUSE_PASSWORD:-}"

if [[ -n "${password}" ]]; then
  exec clickhouse-client --user "${user}" --password "${password}" --query "SELECT 1"
fi

exec clickhouse-client --user "${user}" --query "SELECT 1"
