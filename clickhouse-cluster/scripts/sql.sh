#!/usr/bin/env bash
# Opens an interactive ClickHouse SQL console (clickhouse-client) inside a cluster node,
# similar to psql. Supports multi-line queries, node/database selection, one-off queries,
# and piped SQL input from stdin.
#
# Usage:
#   ./scripts/sql.sh [options] [-- <extra clickhouse-client args>]
#
# Examples:
#   ./scripts/sql.sh                          # Interactive console on clickhouse-node-1
#   ./scripts/sql.sh --node 2 --db little_eye # Connect to node 2 with database little_eye
#   ./scripts/sql.sh -q "SHOW DATABASES"      # Run a one-off query
#   cat init.sql | ./scripts/sql.sh           # Pipe SQL file into node 1

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=./shared/run_compose.sh
source "${PROJECT_ROOT}/scripts/shared/run_compose.sh"
# shellcheck source=./shared/get_node_count.sh
source "${PROJECT_ROOT}/scripts/shared/get_node_count.sh"
# shellcheck source=./shared/validate_positive_int.sh
source "${PROJECT_ROOT}/scripts/shared/validate_positive_int.sh"
# shellcheck source=./shared/validate_sql_identifier.sh
source "${PROJECT_ROOT}/scripts/shared/validate_sql_identifier.sh"

load_env "${PROJECT_ROOT}"

node_index="1"
database="${CLICKHOUSE_DB}"
inline_query=""
extra_args=()

print_usage() {
  cat <<EOF
Usage: $0 [options] [-- <extra clickhouse-client args>]

Options:
  -n, --node <N>          Target replica index (1-based, default: 1)
  -d, --db <database>     Initial database (default: ${CLICKHOUSE_DB})
  -q, --query <sql>       Execute a single SQL query and exit
  -h, --help              Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -n|--node)
      node_index="${2:-}"
      shift 2
      ;;
    -d|--db)
      database="${2:-}"
      shift 2
      ;;
    -q|--query)
      inline_query="${2:-}"
      shift 2
      ;;
    -h|--help)
      print_usage
      exit 0
      ;;
    --)
      shift
      extra_args+=("$@")
      break
      ;;
    *)
      echo "Error: Unknown argument '$1'. Use '--' to forward raw clickhouse-client flags." >&2
      print_usage >&2
      exit 1
      ;;
  esac
done

validate_positive_int "${node_index}" "--node"
validate_sql_identifier "${database}" "--db"

node_count="$(get_node_count "${PROJECT_ROOT}")"
if ((node_index > node_count)); then
  echo "Error: --node ${node_index} exceeds configured replica count (${node_count})." >&2
  exit 1
fi

service_name="clickhouse-node-${node_index}"
client_args=(
  --user "${CLICKHOUSE_USER}"
  --database "${database}"
  --multiline
)

if [[ -n "${CLICKHOUSE_PASSWORD}" ]]; then
  client_args+=(--password "${CLICKHOUSE_PASSWORD}")
fi

if [[ -n "${inline_query}" ]]; then
  client_args+=(--query "${inline_query}")
fi

if ((${#extra_args[@]} > 0)); then
  client_args+=("${extra_args[@]}")
fi

exec_args=()
# Disable pseudo-TTY when running a one-off query or receiving piped stdin.
if [[ -n "${inline_query}" ]] || [[ ! -t 0 ]]; then
  exec_args+=(-T)
fi

run_compose "${PROJECT_ROOT}" exec ${exec_args[@]+"${exec_args[@]}"} \
  "${service_name}" clickhouse-client "${client_args[@]}"
