#!/usr/bin/env bash
# Shared helper: asserts two strings are equal and returns non-zero on mismatch.
#
# Usage (sourced by test scripts):
#   source "${PROJECT_ROOT}/scripts/shared/assert_equals.sh"
#   assert_equals "expected" "${actual}" "node-2 row count"

# Compares expected and actual strings; returns 1 with diff details on mismatch.
# Params:
#   $1 - expected: expected value
#   $2 - actual: observed value
#   $3 - label: description of the assertion
assert_equals() {
  local expected="${1?expected value is required}"
  local actual="${2?actual value is required}"
  local label="${3:-assertion}"

  if [[ "${actual}" != "${expected}" ]]; then
    echo "FAIL: ${label}" >&2
    echo "  Expected:" >&2
    printf '    %s\n' "${expected}" >&2
    echo "  Actual:" >&2
    printf '    %s\n' "${actual}" >&2
    return 1
  fi

  echo "PASS: ${label}"
}
