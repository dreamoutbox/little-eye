#!/usr/bin/env bash
# Verifies that a target release git tag does not already exist locally.
#
# Usage:
#   ./scripts/subs/release/verify_tag_available.sh <tag>
#
# Examples:
#   ./scripts/subs/release/verify_tag_available.sh v0.1.1

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

tag="${1:-}"
if [[ -z "${tag}" ]]; then
  echo "Usage: $0 <tag>" >&2
  exit 1
fi

if git -C "${REPO_ROOT}" rev-parse -q --verify "refs/tags/${tag}" >/dev/null 2>&1; then
  echo "Error: Git tag '${tag}' already exists." >&2
  exit 1
fi
