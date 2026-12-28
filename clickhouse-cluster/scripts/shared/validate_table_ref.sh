#!/usr/bin/env bash
# Shared helper: validates a qualified ClickHouse table reference (<database>.<table>).
#
# Usage (sourced by cluster scripts):
#   source "${PROJECT_ROOT}/scripts/shared/validate_table_ref.sh"
#   validate_table_ref "analytics.events"

# Ensures a table reference is formatted as <database>.<table> with valid SQL identifiers.
# Params:
#   $1 - table_ref: qualified table name to validate
validate_table_ref() {
  local table_ref="${1:-}"

  if [[ ! "${table_ref}" =~ ^[a-zA-Z_][a-zA-Z0-9_]*\.[a-zA-Z_][a-zA-Z0-9_]*$ ]]; then
    echo "Error: --table must be formatted as <database>.<table>, got '${table_ref}'." >&2
    exit 1
  fi
}
