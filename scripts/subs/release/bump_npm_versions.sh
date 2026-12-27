#!/usr/bin/env bash
# Updates version fields in all frontend and demo-app package.json and package-lock.json files.
#
# Usage:
#   ./scripts/subs/release/bump_npm_versions.sh <next-version>
#
# Examples:
#   ./scripts/subs/release/bump_npm_versions.sh 0.1.1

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

if ! command -v jq >/dev/null 2>&1; then
  echo "Error: jq is required to update package.json and package-lock.json files." >&2
  exit 1
fi

readonly PACKAGE_DIRS=(
  "frontend/recorder"
  "frontend/dashboard"
  "test-apps/react-todo"
  "test-apps/static-todo"
)

tmp_file=""
trap 'rm -f "${tmp_file}"' EXIT

for pkg_dir in "${PACKAGE_DIRS[@]}"; do
  pkg_json="${REPO_ROOT}/${pkg_dir}/package.json"
  lock_json="${REPO_ROOT}/${pkg_dir}/package-lock.json"

  log_info "Updating ${pkg_dir}/package.json to ${next_version}..."
  tmp_file="$(mktemp)"
  jq --arg version "${next_version}" '.version = $version' "${pkg_json}" > "${tmp_file}"
  mv "${tmp_file}" "${pkg_json}"

  if [[ -f "${lock_json}" ]]; then
    log_info "Updating ${pkg_dir}/package-lock.json to ${next_version}..."
    tmp_file="$(mktemp)"
    jq --arg version "${next_version}" \
      '.version = $version | .packages[""].version = $version | if .packages["../../frontend/recorder"] then .packages["../../frontend/recorder"].version = $version else . end' \
      "${lock_json}" > "${tmp_file}"
    mv "${tmp_file}" "${lock_json}"
  fi
done
