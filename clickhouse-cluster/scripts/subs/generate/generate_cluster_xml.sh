#!/usr/bin/env bash
# Generates ClickHouse remote_servers cluster XML for a 1-shard x N-replica topology.
#
# Usage:
#   ./scripts/subs/generate/generate_cluster_xml.sh <node_count> <output_file>
#
# Example:
#   ./scripts/subs/generate/generate_cluster_xml.sh 3 ./generated/config/cluster.xml

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=../../shared/validate_positive_int.sh
source "${PROJECT_ROOT}/scripts/shared/validate_positive_int.sh"

load_env "${PROJECT_ROOT}"

node_count="${1:-}"
output_file="${2:-}"

if [[ -z "${output_file}" ]]; then
  echo "Usage: $0 <node_count> <output_file>" >&2
  exit 1
fi

validate_positive_int "${node_count}" "node_count"

readonly INTERNAL_NATIVE_PORT="9000"
temp_file="${output_file}.tmp"
mkdir -p "$(dirname "${output_file}")"

{
  cat <<EOF
<clickhouse>
    <remote_servers>
        <${CLUSTER_NAME}>
            <secret from_env="CLICKHOUSE_CLUSTER_SECRET"/>
            <shard>
                <internal_replication>true</internal_replication>
EOF

  for ((i = 1; i <= node_count; i++)); do
    cat <<EOF
                <replica>
                    <host>clickhouse-node-${i}</host>
                    <port>${INTERNAL_NATIVE_PORT}</port>
                </replica>
EOF
  done

  cat <<EOF
            </shard>
        </${CLUSTER_NAME}>
    </remote_servers>
</clickhouse>
EOF
} > "${temp_file}"

mv "${temp_file}" "${output_file}"
