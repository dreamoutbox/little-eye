#!/usr/bin/env bash
# Bumps workspace manifest versions (Cargo, npm packages, Helm chart), creates a release
# commit and annotated vX.Y.Z git tag, and optionally pushes both to origin to trigger GHCR CI.
#
# Usage:
#   ./scripts/release.sh <major|minor|patch> [--push] [--dry-run]
#
# Arguments:
#   <major|minor|patch>   Semantic version segment to increment
#
# Options:
#   --push                Push the release commit and tag to origin after tagging
#   --dry-run             Show planned version bump and actions without modifying files or git
#   -h, --help            Show this help message
#
# Examples:
#   ./scripts/release.sh patch
#   ./scripts/release.sh minor --push
#   ./scripts/release.sh major --dry-run

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"
# shellcheck source=./shared/get_current_version.sh
source "${REPO_ROOT}/scripts/shared/get_current_version.sh"
# shellcheck source=./shared/bump_semver.sh
source "${REPO_ROOT}/scripts/shared/bump_semver.sh"

usage() {
  sed -n '2,19p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

bump_type=""
should_push="false"
dry_run="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    major|minor|patch)
      if [[ -n "${bump_type}" ]]; then
        echo "Error: Bump type specified more than once ('${bump_type}' and '$1')." >&2
        exit 1
      fi
      bump_type="$1"
      shift
      ;;
    --push)
      should_push="true"
      shift
      ;;
    --dry-run)
      dry_run="true"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Error: Unknown argument '$1'." >&2
      echo "Run '$0 --help' for usage." >&2
      exit 1
      ;;
  esac
done

if [[ -z "${bump_type}" ]]; then
  echo "Error: Bump type (<major|minor|patch>) is required." >&2
  echo "Run '$0 --help' for usage." >&2
  exit 1
fi

"${REPO_ROOT}/scripts/subs/release/check_git_clean.sh"

current_version="$(get_current_version "${REPO_ROOT}/Cargo.toml")"
next_version="$(bump_semver "${current_version}" "${bump_type}")"
tag="v${next_version}"

"${REPO_ROOT}/scripts/subs/release/verify_tag_available.sh" "${tag}"

if [[ "${dry_run}" == "true" ]]; then
  log_info "Dry run: ${current_version} -> ${next_version} (tag: ${tag}, push: ${should_push})"
  exit 0
fi

log_info "Preparing release ${tag} (${current_version} -> ${next_version})..."

"${REPO_ROOT}/scripts/subs/release/bump_cargo_version.sh" "${next_version}"
"${REPO_ROOT}/scripts/subs/release/bump_npm_versions.sh" "${next_version}"
"${REPO_ROOT}/scripts/subs/release/bump_helm_version.sh" "${next_version}"
"${REPO_ROOT}/scripts/subs/release/create_release_commit_and_tag.sh" "${next_version}"

if [[ "${should_push}" == "true" ]]; then
  "${REPO_ROOT}/scripts/subs/release/push_release.sh" "${tag}"
  log_info "Release ${tag} pushed. GitHub Actions will build, test, and push images to GHCR."
else
  log_info "Release ${tag} created locally."
  log_info "Review with 'git show ${tag}', then publish with: git push origin HEAD && git push origin ${tag}"
fi
