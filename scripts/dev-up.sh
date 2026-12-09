#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

up_args=(up -d --wait)
for arg in "$@"; do
  case "${arg}" in
    --build)
      up_args+=(--build)
      ;;
    *)
      echo "Usage: $0 [--build]" >&2
      exit 1
      ;;
  esac
done

docker compose -f "${REPO_ROOT}/docker/docker-compose.yml" "${up_args[@]}"
"${SCRIPT_DIR}/create-topic.sh"
