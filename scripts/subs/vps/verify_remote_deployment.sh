#!/usr/bin/env bash
# Verifies deployed containers and HTTP health endpoints on the VPS and prints
# the access URLs for the deployed services.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 VPS_REMOTE_DIR=/opt/little-eye \
#     ./scripts/subs/vps/verify_remote_deployment.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/read_remote_env_value.sh
source "${REPO_ROOT}/scripts/shared/read_remote_env_value.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

remote_dir="${VPS_REMOTE_DIR:-/opt/little-eye}"
remote_env="${remote_dir}/.env"
quoted_remote_dir="$(printf '%q' "${remote_dir}")"
skip_demo_apps="${VPS_SKIP_DEMO_APPS:-false}"

ingest_port="$(read_remote_env_value "${remote_env}" "INGEST_PORT" "3001")"
api_port="$(read_remote_env_value "${remote_env}" "API_PORT" "3002")"
dashboard_port="$(read_remote_env_value "${remote_env}" "DASHBOARD_PORT" "3000")"
demo_apps_port="$(read_remote_env_value "${remote_env}" "DEMO_APPS_PORT" "5174")"
kafka_ui_port="$(read_remote_env_value "${remote_env}" "KAFKA_UI_PORT" "8085")"

log_info "Checking HTTP health endpoints on VPS..."
run_vps_ssh "curl -fsS http://127.0.0.1:${ingest_port}/healthz >/dev/null" < /dev/null
run_vps_ssh "curl -fsS http://127.0.0.1:${api_port}/healthz >/dev/null" < /dev/null
run_vps_ssh "curl -fsS http://127.0.0.1:${dashboard_port}/ >/dev/null" < /dev/null
if [[ "${skip_demo_apps}" != "true" ]]; then
  run_vps_ssh "curl -fsS http://127.0.0.1:${demo_apps_port}/ >/dev/null" < /dev/null
fi

compose_files=(
  docker-compose.clickhouse.yml
  docker-compose.kafka.yml
  docker-compose.little-eye.yml
)
if [[ "${skip_demo_apps}" != "true" ]]; then
  compose_files+=(docker-compose.demo-apps.yml)
fi

log_info "Container status across VPS stacks:"
for compose_file in "${compose_files[@]}"; do
  run_vps_ssh "cd ${quoted_remote_dir} && docker compose -f ${compose_file} ps" < /dev/null
done

log_info "VPS test deployment succeeded."
echo ""
echo "Deployed endpoints:"
echo "  Dashboard:     http://${VPS_IP}:${dashboard_port}"
echo "  Ingest API:    http://${VPS_IP}:${ingest_port}/healthz"
echo "  Query API:     http://${VPS_IP}:${api_port}/healthz"
if [[ "${skip_demo_apps}" != "true" ]]; then
  echo "  Demo Apps:     http://${VPS_IP}:${demo_apps_port}/react-todo/ , http://${VPS_IP}:${demo_apps_port}/static-todo/"
fi
echo "  Kafka UI:      ssh -N -L ${kafka_ui_port}:127.0.0.1:${kafka_ui_port} -i ${VPS_KEY} -p ${VPS_PORT:-22} ${VPS_USER}@${VPS_IP}  (then open http://127.0.0.1:${kafka_ui_port})"
