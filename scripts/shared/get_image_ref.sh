#!/usr/bin/env bash
# Shared helper: resolves a buildable service name to its local Docker image reference.
#
# Usage (sourced by build scripts):
#   source "${REPO_ROOT}/scripts/shared/get_image_ref.sh"
#   image_ref="$(get_image_ref "api-server")"

# Prints little-eye/<service>:${IMAGE_TAG:-local} after validating the service name.
# Params:
#   $1 - service: one of ingest-server, trace-consumer, api-server, dashboard, demo-apps, operator
get_image_ref() {
  local service="${1:-}"
  local tag="${IMAGE_TAG:-local}"

  case "${service}" in
    ingest-server|trace-consumer|api-server|dashboard|demo-apps|operator)
      echo "little-eye/${service}:${tag}"
      ;;
    *)
      echo "Error: Unknown buildable service '${service}'. Expected one of: ingest-server, trace-consumer, api-server, dashboard, demo-apps, operator." >&2
      return 1
      ;;
  esac
}
