#!/usr/bin/env bash
# Shared helper: reads the current semantic version from Cargo.toml [workspace.package].
#
# Usage (sourced by release scripts):
#   source "${REPO_ROOT}/scripts/shared/get_current_version.sh"
#   current_version="$(get_current_version "${REPO_ROOT}/Cargo.toml")"

# Prints the X.Y.Z version defined under [workspace.package] in the given Cargo.toml.
# Params:
#   $1 - cargo_toml: path to workspace Cargo.toml
get_current_version() {
  local cargo_toml="${1:?cargo_toml path is required}"
  local version

  if [[ ! -f "${cargo_toml}" ]]; then
    echo "Error: Cargo.toml not found at '${cargo_toml}'." >&2
    return 1
  fi

  version="$(
    awk '
      /^\[workspace\.package\]/ { in_section = 1; next }
      /^\[/ { in_section = 0; next }
      in_section && /^version[[:space:]]*=/ {
        sub(/^version[[:space:]]*=[[:space:]]*"/, "")
        sub(/".*$/, "")
        print
        exit
      }
    ' "${cargo_toml}"
  )"

  if [[ ! "${version}" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "Error: Could not read valid semver version from '${cargo_toml}' (got '${version}')." >&2
    return 1
  fi

  echo "${version}"
}
