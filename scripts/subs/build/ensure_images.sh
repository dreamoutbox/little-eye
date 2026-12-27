#!/usr/bin/env bash
# Checks that all required little-eye local images exist and builds any missing ones.
#
# Usage:
#   ./scripts/subs/build/ensure_images.sh
#
# Example:
#   ./scripts/subs/build/ensure_images.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/get_image_ref.sh
source "${REPO_ROOT}/scripts/shared/get_image_ref.sh"

readonly APP_SERVICES=(ingest-server trace-consumer api-server dashboard demo-apps)

for service in "${APP_SERVICES[@]}"; do
  image_ref="$(get_image_ref "${service}")"
  if ! docker image inspect "${image_ref}" >/dev/null 2>&1; then
    "${SCRIPT_DIR}/build_image.sh" "${service}"
  fi
done
