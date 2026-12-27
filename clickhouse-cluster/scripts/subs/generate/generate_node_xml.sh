#!/usr/bin/env bash
# Generates per-node ClickHouse XML containing replica macros and interserver host.
#
# Usage:
#   ./scripts/subs/generate/generate_node_xml.sh <node_index> <output_file>
#
# Example:
#   ./scripts/subs/generate/generate_node_xml.sh 1 ./generated/config/node-1/node.xml

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=../../shared/validate_positive_int.sh
source "${PROJECT_ROOT}/scripts/shared/validate_positive_int.sh"

load_env "${PROJECT_ROOT}"

node_index="${1:-}"
output_file="${2:-}"

if [[ -z "${output_file}" ]]; then
  echo "Usage: $0 <node_index> <output_file>" >&2
  exit 1
fi

validate_positive_int "${node_index}" "node_index"

readonly SHARD_ID="01"
replica_host="clickhouse-node-${node_index}"
temp_file="${output_file}.tmp"
mkdir -p "$(dirname "${output_file}")"

cat <<EOF > "${temp_file}"
<clickhouse>
    <interserver_http_host>${replica_host}</interserver_http_host>
    <macros>
        <cluster>${CLUSTER_NAME}</cluster>
        <shard>${SHARD_ID}</shard>
        <replica>${replica_host}</replica>
    </macros>
</clickhouse>
EOF

mv "${temp_file}" "${output_file}"
