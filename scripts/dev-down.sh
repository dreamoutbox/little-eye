#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

down_args=(down)
for arg in "$@"; do
  case "${arg}" in
    -v|--volumes)
      down_args+=(-v)
      ;;
    *)
      echo "Usage: $0 [-v|--volumes]" >&2
      exit 1
      ;;
  esac
done

docker compose -f "${REPO_ROOT}/docker/docker-compose.yml" "${down_args[@]}"
