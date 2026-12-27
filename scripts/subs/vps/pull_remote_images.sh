#!/usr/bin/env bash
# Pulls container images for all active VPS compose files from their configured registries.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 VPS_REMOTE_DIR=/opt/little-eye \
#     ./scripts/subs/vps/pull_remote_images.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

remote_dir="${VPS_REMOTE_DIR:-/opt/little-eye}"
quoted_remote_dir="$(printf '%q' "${remote_dir}")"
skip_demo_apps="${VPS_SKIP_DEMO_APPS:-false}"

compose_files=(
  docker-compose.clickhouse.yml
  docker-compose.kafka.yml
  docker-compose.little-eye.yml
)
if [[ "${skip_demo_apps}" != "true" ]]; then
  compose_files+=(docker-compose.demo-apps.yml)
fi

for compose_file in "${compose_files[@]}"; do
  log_info "Pulling images for ${compose_file} on VPS..."
  run_vps_ssh "cd ${quoted_remote_dir} && docker compose -f ${compose_file} pull" < /dev/null
done
