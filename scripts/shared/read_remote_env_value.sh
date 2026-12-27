#!/usr/bin/env bash
# Shared helper: reads a single KEY=VALUE entry from the remote VPS .env file.
#
# Usage (sourced by VPS deploy scripts):
#   source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
#   source "${REPO_ROOT}/scripts/shared/read_remote_env_value.sh"
#   port="$(read_remote_env_value "/opt/little-eye/.env" "API_PORT" "3002")"

# Prints the value of a key from a remote .env file, or a default if unset/missing.
# Requires run_vps_ssh to be sourced and VPS_USER/VPS_IP/VPS_KEY configured.
# Params:
#   $1 - remote_env_path: path to the remote .env file
#   $2 - key: environment variable name to look up
#   $3 - default_value: optional fallback value when key is missing or empty
read_remote_env_value() {
  local remote_env_path="${1:?remote_env_path is required}"
  local key="${2:?key is required}"
  local default_value="${3:-}"
  local quoted_env_path
  local value

  quoted_env_path="$(printf '%q' "${remote_env_path}")"
  value="$(
    run_vps_ssh "awk -F= -v k='${key}' '\$1 == k {sub(/^[^=]*=/, \"\"); print; exit}' ${quoted_env_path} 2>/dev/null || true" < /dev/null \
      | tr -d '\r\n'
  )"
  echo "${value:-${default_value}}"
}
