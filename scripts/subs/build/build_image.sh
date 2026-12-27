#!/usr/bin/env bash
# Builds a single little-eye Docker image from docker/<service>.Dockerfile.
#
# Usage:
#   ./scripts/subs/build/build_image.sh <service> [docker-build-args...]
#
# Examples:
#   ./scripts/subs/build/build_image.sh api-server
#   ./scripts/subs/build/build_image.sh ingest-server --no-cache

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/get_image_ref.sh
source "${REPO_ROOT}/scripts/shared/get_image_ref.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

service="${1:-}"
if [[ -z "${service}" ]]; then
  echo "Usage: $0 <service> [docker-build-args...]" >&2
  exit 1
fi
shift

image_ref="$(get_image_ref "${service}")"
dockerfile="${REPO_ROOT}/docker/${service}.Dockerfile"

log_info "Building ${image_ref} from docker/${service}.Dockerfile..."
docker build -t "${image_ref}" -f "${dockerfile}" "$@" "${REPO_ROOT}"
