#!/usr/bin/env bash
# Pushes the current branch and release tag to origin.
#
# Usage:
#   ./scripts/subs/release/push_release.sh <tag>
#
# Examples:
#   ./scripts/subs/release/push_release.sh v0.1.1

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

tag="${1:-}"
if [[ -z "${tag}" ]]; then
  echo "Usage: $0 <tag>" >&2
  exit 1
fi

current_branch="$(git -C "${REPO_ROOT}" symbolic-ref --short HEAD)"

log_info "Pushing branch '${current_branch}' and tag '${tag}' to origin..."
git -C "${REPO_ROOT}" push origin "${current_branch}"
git -C "${REPO_ROOT}" push origin "${tag}"
