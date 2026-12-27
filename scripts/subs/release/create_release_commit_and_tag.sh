#!/usr/bin/env bash
# Stages release manifest changes, creates the release commit, and tags it as v<next-version>.
#
# Usage:
#   ./scripts/subs/release/create_release_commit_and_tag.sh <next-version>
#
# Examples:
#   ./scripts/subs/release/create_release_commit_and_tag.sh 0.1.1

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

tag="v${next_version}"

readonly RELEASE_FILES=(
  "Cargo.toml"
  "Cargo.lock"
  "frontend/recorder/package.json"
  "frontend/recorder/package-lock.json"
  "frontend/dashboard/package.json"
  "frontend/dashboard/package-lock.json"
  "test-apps/react-todo/package.json"
  "test-apps/react-todo/package-lock.json"
  "test-apps/static-todo/package.json"
  "charts/little-eye-operator/Chart.yaml"
)

log_info "Staging release manifest files..."
git -C "${REPO_ROOT}" add -- "${RELEASE_FILES[@]}"

log_info "Creating commit 'chore(release): ${tag}'..."
git -C "${REPO_ROOT}" commit -m "chore(release): ${tag}"

log_info "Creating annotated tag '${tag}'..."
git -C "${REPO_ROOT}" tag -a "${tag}" -m "Release ${tag}"
