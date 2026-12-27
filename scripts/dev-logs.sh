#!/usr/bin/env bash
# Streams container logs (logs -f) for the local dev stack or specific service names.
#
# Usage:
#   ./scripts/dev-logs.sh [service...]
#
# Examples:
#   ./scripts/dev-logs.sh
#   ./scripts/dev-logs.sh ingest-server trace-consumer

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# shellcheck source=./shared/run_dev_compose.sh
source "${REPO_ROOT}/scripts/shared/run_dev_compose.sh"

if [[ "${1:-}" == "-h" ]] || [[ "${1:-}" == "--help" ]]; then
  echo "Usage: $0 [service...]"
  exit 0
fi

run_dev_compose "${REPO_ROOT}" logs -f "$@"
