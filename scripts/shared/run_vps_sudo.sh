#!/usr/bin/env bash
# Shared helper: executes a command with root privileges over SSH on the target VPS
# (directly when connected as root, or via non-interactive sudo otherwise).
#
# Usage (sourced by VPS deploy scripts):
#   source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
#   source "${REPO_ROOT}/scripts/shared/run_vps_sudo.sh"
#   VPS_USER=ubuntu VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 run_vps_sudo "k3s kubectl get nodes"

# Runs a shell command as root on the configured VPS host via run_vps_ssh.
# Requires run_vps_ssh to be sourced and VPS_USER/VPS_IP/VPS_KEY configured.
# Params:
#   $1 - remote_cmd: bash command string executed with root privileges
run_vps_sudo() {
  local remote_cmd="${1:?remote_cmd is required}"
  local quoted_cmd
  quoted_cmd="$(printf '%q' "${remote_cmd}")"

  run_vps_ssh "if [ \"\$(id -u)\" -eq 0 ]; then bash -c ${quoted_cmd}; elif command -v sudo >/dev/null 2>&1; then sudo -n bash -c ${quoted_cmd}; else echo 'Error: root or passwordless sudo is required on the target VPS.' >&2; exit 1; fi"
}
