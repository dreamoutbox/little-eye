#!/usr/bin/env bash
# Synchronizes all generated cluster config files and docker-compose.nodes.yml for N nodes.
# Does not delete stale node config directories so containers can stop cleanly first.
#
# Usage:
#   ./scripts/subs/generate/sync_topology_files.sh <node_count>
#
# Example:
#   ./scripts/subs/generate/sync_topology_files.sh 3

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/load_env.sh
source "${PROJECT_ROOT}/scripts/shared/load_env.sh"
# shellcheck source=../../shared/validate_positive_int.sh
source "${PROJECT_ROOT}/scripts/shared/validate_positive_int.sh"
# shellcheck source=../../shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

load_env "${PROJECT_ROOT}"

node_count="${1:-}"
validate_positive_int "${node_count}" "node_count"

generated_dir="${PROJECT_ROOT}/generated"
master_cluster_xml="${generated_dir}/config/cluster.xml"
common_xml="${PROJECT_ROOT}/config/server/common.xml"
nodes_compose="${generated_dir}/docker-compose.nodes.yml"

mkdir -p "${generated_dir}/config"

"${SCRIPT_DIR}/generate_cluster_xml.sh" "${node_count}" "${master_cluster_xml}"

for ((i = 1; i <= node_count; i++)); do
  node_dir="${generated_dir}/config/node-${i}"
  mkdir -p "${node_dir}"

  # Copy into temp file then move so running containers never read partial XML.
  cp "${common_xml}" "${node_dir}/common.xml.tmp"
  mv "${node_dir}/common.xml.tmp" "${node_dir}/common.xml"

  cp "${master_cluster_xml}" "${node_dir}/cluster.xml.tmp"
  mv "${node_dir}/cluster.xml.tmp" "${node_dir}/cluster.xml"

  "${SCRIPT_DIR}/generate_node_xml.sh" "${i}" "${node_dir}/node.xml"
done

"${SCRIPT_DIR}/generate_nodes_compose.sh" "${node_count}" "${nodes_compose}"

printf '%s\n' "${node_count}" > "${generated_dir}/.node-count"
log_info "Generated topology files for ${node_count} ClickHouse node(s)."
