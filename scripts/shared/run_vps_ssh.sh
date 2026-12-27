#!/usr/bin/env bash
# Shared helper: executes a command over SSH against the target VPS using explicit
# user, IP/host, private key, and SSH port configuration.
#
# Usage (sourced by VPS deploy scripts):
#   source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 run_vps_ssh "docker ps"

# Runs an SSH command on the configured VPS host.
# Requires environment variables: VPS_USER, VPS_IP, VPS_KEY (optional: VPS_PORT=22).
# Params:
#   $1..$N - remote_cmd: command string or arguments executed on the remote VPS
run_vps_ssh() {
  local user="${VPS_USER:?VPS_USER is required}"
  local ip="${VPS_IP:?VPS_IP is required}"
  local key="${VPS_KEY:?VPS_KEY is required}"
  local port="${VPS_PORT:-22}"

  ssh \
    -i "${key}" \
    -p "${port}" \
    -o BatchMode=yes \
    -o StrictHostKeyChecking=accept-new \
    -o ConnectTimeout=10 \
    "${user}@${ip}" \
    "$@"
}
