#!/usr/bin/env bash
# Starts the modular VPS Docker Compose stacks in dependency order:
# clickhouse -> kafka (+ topic init) -> little-eye -> demo-apps (optional).
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 VPS_REMOTE_DIR=/opt/little-eye \
#     ./scripts/subs/vps/start_remote_stacks.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

remote_dir="${VPS_REMOTE_DIR:-/opt/little-eye}"
quoted_remote_dir="$(printf '%q' "${remote_dir}")"
skip_demo_apps="${VPS_SKIP_DEMO_APPS:-false}"

log_info "Starting ClickHouse stack on VPS..."
run_vps_ssh "cd ${quoted_remote_dir} && docker compose -f docker-compose.clickhouse.yml up -d --wait --remove-orphans" < /dev/null

log_info "Starting Kafka + Kafka UI stack on VPS..."
run_vps_ssh "cd ${quoted_remote_dir} && docker compose -f docker-compose.kafka.yml up -d --wait --remove-orphans" < /dev/null

"${SCRIPT_DIR}/create_remote_kafka_topic.sh"

log_info "Starting little-eye application stack on VPS..."
run_vps_ssh "cd ${quoted_remote_dir} && docker compose -f docker-compose.little-eye.yml up -d --wait --remove-orphans" < /dev/null

if [[ "${skip_demo_apps}" != "true" ]]; then
  log_info "Starting demo-apps stack on VPS..."
  run_vps_ssh "cd ${quoted_remote_dir} && docker compose -f docker-compose.demo-apps.yml up -d --wait --remove-orphans" < /dev/null
fi
