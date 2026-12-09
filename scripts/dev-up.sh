#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
source "${SCRIPT_DIR}/compose-files.sh"

up_args=(up -d --wait --remove-orphans)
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

docker compose "${COMPOSE_FILE_ARGS[@]}" "${up_args[@]}"
"${SCRIPT_DIR}/create-topic.sh"
