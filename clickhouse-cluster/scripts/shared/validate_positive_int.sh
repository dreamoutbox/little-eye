#!/usr/bin/env bash
# Shared helper: validates that a value is a positive integer (>= 1).
#
# Usage (sourced by cluster scripts):
#   source "${PROJECT_ROOT}/scripts/shared/validate_positive_int.sh"
#   validate_positive_int "${count}" "node count"

# Exits with an error if value is not a positive integer >= 1.
# Params:
#   $1 - value: candidate integer string
#   $2 - label: human-readable field name for error reporting
validate_positive_int() {
  local value="${1:-}"
  local label="${2:-value}"

  if [[ ! "${value}" =~ ^[1-9][0-9]*$ ]]; then
    echo "Error: ${label} must be a positive integer (>= 1), got '${value}'." >&2
    exit 1
  fi
}
