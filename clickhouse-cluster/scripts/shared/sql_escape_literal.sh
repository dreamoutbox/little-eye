#!/usr/bin/env bash
# Shared helper: escapes a string for safe inclusion inside ClickHouse single-quoted SQL literals.
#
# Usage (sourced by cluster scripts):
#   source "${PROJECT_ROOT}/scripts/shared/sql_escape_literal.sh"
#   escaped="$(sql_escape_literal "s3'secret\\val")"

# Escapes backslashes and single quotes for ClickHouse SQL string literals.
# Params:
#   $1 - raw_value: string to escape
sql_escape_literal() {
  local raw_value="${1-}"
  local escaped="${raw_value//\\/\\\\}"
  escaped="${escaped//\'/\\\'}"
  printf '%s' "${escaped}"
}
