#!/usr/bin/env bash
# Shared helper: validates that a ClickHouse SQL identifier is well-formed.
#
# Usage (sourced by cluster scripts):
#   source "${PROJECT_ROOT}/scripts/shared/validate_sql_identifier.sh"
#   validate_sql_identifier "analytics" "--db"

# Ensures a database or table name is a valid unquoted SQL identifier.
# Params:
#   $1 - value: identifier to validate
#   $2 - label: flag or field name for error reporting
validate_sql_identifier() {
  local value="${1:-}"
  local label="${2:-identifier}"

  if [[ ! "${value}" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ ]]; then
    echo "Error: ${label} must be a valid SQL identifier, got '${value}'." >&2
    exit 1
  fi
}
