#!/usr/bin/env bash
# Idempotently creates the trace-events Kafka topic inside the remote Kafka container.
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 VPS_REMOTE_DIR=/opt/little-eye \
#     ./scripts/subs/vps/create_remote_kafka_topic.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"
# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

remote_dir="${VPS_REMOTE_DIR:-/opt/little-eye}"
quoted_remote_dir="$(printf '%q' "${remote_dir}")"

readonly KAFKA_BOOTSTRAP="localhost:29092"
readonly TOPIC_NAME="trace-events"
readonly TOPIC_PARTITIONS="6"
readonly TOPIC_REPLICATION_FACTOR="1"

log_info "Ensuring '${TOPIC_NAME}' Kafka topic exists on VPS..."
run_vps_ssh "cd ${quoted_remote_dir} && docker compose -f docker-compose.kafka.yml exec -T kafka \
  /opt/kafka/bin/kafka-topics.sh \
  --bootstrap-server ${KAFKA_BOOTSTRAP} \
  --create \
  --topic ${TOPIC_NAME} \
  --partitions ${TOPIC_PARTITIONS} \
  --replication-factor ${TOPIC_REPLICATION_FACTOR} \
  --if-not-exists" < /dev/null
