#!/usr/bin/env bash
# Idempotently creates the shared external Docker bridge network on the VPS.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 VPS_REMOTE_DIR=/opt/little-eye \
#     ./scripts/subs/vps/ensure_remote_network.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/read_remote_env_value.sh
source "${REPO_ROOT}/scripts/shared/read_remote_env_value.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

remote_dir="${VPS_REMOTE_DIR:-/opt/little-eye}"
network_name="$(read_remote_env_value "${remote_dir}/.env" "DOCKER_NETWORK" "little-eye-net")"
quoted_network="$(printf '%q' "${network_name}")"

log_info "Ensuring external Docker network '${network_name}' exists on VPS..."
run_vps_ssh "docker network inspect ${quoted_network} >/dev/null 2>&1 || docker network create --driver bridge ${quoted_network}" < /dev/null
log_info "Docker network '${network_name}' is ready."
