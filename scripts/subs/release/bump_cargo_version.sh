#!/usr/bin/env bash
# Updates [workspace.package] version in Cargo.toml and refreshes Cargo.lock offline.
#
# Usage:
#   ./scripts/subs/release/bump_cargo_version.sh <next-version>
#
# Examples:
#   ./scripts/subs/release/bump_cargo_version.sh 0.1.1

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

next_version="${1:-}"
if [[ -z "${next_version}" ]]; then
  echo "Usage: $0 <next-version>" >&2
  exit 1
fi

if ! command -v cargo >/dev/null 2>&1; then
  echo "Error: cargo is required to update Cargo.lock." >&2
  exit 1
fi

cargo_toml="${REPO_ROOT}/Cargo.toml"
tmp_file="$(mktemp)"
trap 'rm -f "${tmp_file}"' EXIT

log_info "Updating Cargo.toml workspace version to ${next_version}..."
awk -v version="${next_version}" '
  BEGIN { in_workspace_pkg = 0; updated = 0 }
  /^\[workspace\.package\]/ { in_workspace_pkg = 1; print; next }
  /^\[/ { in_workspace_pkg = 0; print; next }
  in_workspace_pkg && /^version[[:space:]]*=/ {
    print "version = \"" version "\""
    updated = 1
    next
  }
  { print }
  END { if (!updated) exit 1 }
' "${cargo_toml}" > "${tmp_file}"

mv "${tmp_file}" "${cargo_toml}"

log_info "Refreshing Cargo.lock for workspace packages..."
cargo update --manifest-path "${cargo_toml}" --workspace --offline
