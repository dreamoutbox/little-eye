#!/usr/bin/env bash
# Verifies that the git repository is on a branch with a clean working tree and index.
#
# Usage:
#   ./scripts/subs/release/check_git_clean.sh
#
# Examples:
#   ./scripts/subs/release/check_git_clean.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

if ! git -C "${REPO_ROOT}" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "Error: '${REPO_ROOT}' is not inside a git repository." >&2
  exit 1
fi

current_branch="$(git -C "${REPO_ROOT}" symbolic-ref --short -q HEAD || true)"
if [[ -z "${current_branch}" ]]; then
  echo "Error: Detached HEAD state is not allowed for creating a release." >&2
  exit 1
fi

if [[ -n "$(git -C "${REPO_ROOT}" status --porcelain)" ]]; then
  echo "Error: Working tree has uncommitted changes. Commit or stash them before releasing." >&2
  exit 1
fi
