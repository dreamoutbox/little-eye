#!/usr/bin/env bash

# Shared compose file arguments so dev-up, dev-down, dev-logs, and build-images
# operate over the same combined stack without duplicating file lists.
COMPOSE_FILE_ARGS=(
  -f "${REPO_ROOT}/docker/docker-compose.base.yml"
  -f "${REPO_ROOT}/docker/docker-compose.dev.yml"
  -f "${REPO_ROOT}/docker/docker-compose.dashboard.yml"
  -f "${REPO_ROOT}/docker/docker-compose.demo-apps.yml"
)
