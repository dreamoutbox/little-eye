#!/usr/bin/env bash
# Builds local Docker images for all little-eye services or specific service names.
#
# Usage:
#   ./scripts/build-images.sh [service...]
#
# Examples:
#   ./scripts/build-images.sh
#   ./scripts/build-images.sh api-server trace-consumer
#   IMAGE_TAG=dev ./scripts/build-images.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

readonly DEFAULT_SERVICES=(ingest-server trace-consumer api-server dashboard demo-apps operator)

if [[ "${1:-}" == "-h" ]] || [[ "${1:-}" == "--help" ]]; then
  echo "Usage: $0 [service...]"
  echo "Services: ${DEFAULT_SERVICES[*]}"
  exit 0
fi

services=("$@")
if [[ ${#services[@]} -eq 0 ]]; then
  services=("${DEFAULT_SERVICES[@]}")
fi

for service in "${services[@]}"; do
  "${REPO_ROOT}/scripts/subs/build/build_image.sh" "${service}"
done
