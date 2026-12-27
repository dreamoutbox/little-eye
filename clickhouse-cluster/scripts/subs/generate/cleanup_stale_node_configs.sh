#!/usr/bin/env bash
# Removes generated per-node config directories for node indices greater than active_node_count.
# Call this after scaled-down containers have stopped.
#
# Usage:
#   ./scripts/subs/generate/cleanup_stale_node_configs.sh <active_node_count>
#
# Example:
#   ./scripts/subs/generate/cleanup_stale_node_configs.sh 3

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/validate_positive_int.sh
source "${PROJECT_ROOT}/scripts/shared/validate_positive_int.sh"
# shellcheck source=../../shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

active_node_count="${1:-}"
validate_positive_int "${active_node_count}" "active_node_count"

config_root="${PROJECT_ROOT}/generated/config"
if [[ ! -d "${config_root}" ]]; then
  exit 0
fi

for dir in "${config_root}"/node-*; do
  [[ -d "${dir}" ]] || continue
  base_name="$(basename "${dir}")"
  index="${base_name#node-}"

  if [[ "${index}" =~ ^[0-9]+$ ]] && ((index > active_node_count)); then
    rm -rf "${dir}"
    log_info "Removed stale config directory: generated/config/${base_name}"
  fi
done
