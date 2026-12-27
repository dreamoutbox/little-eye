#!/usr/bin/env bash
# Shared helper: computes the next semantic version for a major, minor, or patch bump.
#
# Usage (sourced by release scripts):
#   source "${REPO_ROOT}/scripts/shared/bump_semver.sh"
#   next_version="$(bump_semver "0.1.0" "patch")"

# Increments a X.Y.Z semantic version according to bump_type and prints the result.
# Params:
#   $1 - current_version: semantic version in X.Y.Z format
#   $2 - bump_type: one of major, minor, patch
bump_semver() {
  local current_version="${1:?current_version is required}"
  local bump_type="${2:?bump_type is required}"
  local major minor patch

  if [[ ! "${current_version}" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
    echo "Error: Invalid semver '${current_version}'. Expected X.Y.Z." >&2
    return 1
  fi

  major="${BASH_REMATCH[1]}"
  minor="${BASH_REMATCH[2]}"
  patch="${BASH_REMATCH[3]}"

  case "${bump_type}" in
    major)
      echo "$((major + 1)).0.0"
      ;;
    minor)
      echo "${major}.$((minor + 1)).0"
      ;;
    patch)
      echo "${major}.${minor}.$((patch + 1))"
      ;;
    *)
      echo "Error: Invalid bump type '${bump_type}'. Expected one of: major, minor, patch." >&2
      return 1
      ;;
  esac
}
