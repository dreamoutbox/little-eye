#!/usr/bin/env bash
# Uploads ./examples/vps/ compose files, ClickHouse schema, and container scripts
# to the target VPS deployment directory without overwriting remote .env.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 VPS_REMOTE_DIR=/opt/little-eye \
#     ./scripts/subs/vps/sync_compose_files.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

remote_dir="${VPS_REMOTE_DIR:-/opt/little-eye}"
source_dir="${REPO_ROOT}/examples/vps"
quoted_remote_dir="$(printf '%q' "${remote_dir}")"

if [[ ! -d "${source_dir}" ]]; then
  echo "Error: VPS example directory not found: ${source_dir}" >&2
  exit 1
fi

log_info "Syncing examples/vps files to ${VPS_USER}@${VPS_IP}:${remote_dir}..."
tar -C "${source_dir}" --exclude='.env' -cf - . \
  | run_vps_ssh "mkdir -p ${quoted_remote_dir} && tar -xf - -C ${quoted_remote_dir} && chmod +x ${quoted_remote_dir}/scripts/clickhouse-healthcheck.sh"

log_info "Compose files synced."
