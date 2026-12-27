#!/usr/bin/env bash
# Shared helper: prints a timestamped informational message.
#
# Usage (sourced by scripts):
#   source "${REPO_ROOT}/scripts/shared/log_info.sh"
#   log_info "Starting dev stack"

# Writes a timestamped log line to stdout.
# Params:
#   $1 - message: message text to log
log_info() {
  local message="${1:?message is required}"
  printf '[%s] %s\n' "$(date '+%H:%M:%S')" "${message}"
}
