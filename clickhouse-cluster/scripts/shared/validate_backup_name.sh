#!/usr/bin/env bash
# Shared helper: validates that a backup name contains only safe characters.
#
# Usage (sourced by cluster scripts):
#   source "${PROJECT_ROOT}/scripts/shared/validate_backup_name.sh"
#   validate_backup_name "daily-20261228"

# Ensures a backup name starts with an alphanumeric character and uses only [a-zA-Z0-9._-].
# Params:
#   $1 - backup_name: candidate backup identifier
validate_backup_name() {
  local backup_name="${1:-}"

  if [[ ! "${backup_name}" =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ ]]; then
    echo "Error: backup name must match ^[a-zA-Z0-9][a-zA-Z0-9._-]*$, got '${backup_name}'." >&2
    exit 1
  fi
}
