#!/usr/bin/env bash
# Idempotently creates the trace-events Kafka topic inside the running kafka container.
#
# Usage:
#   ./scripts/subs/kafka/create_topic.sh
#
# Example:
#   ./scripts/subs/kafka/create_topic.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

readonly KAFKA_BOOTSTRAP="localhost:9092"
readonly TOPIC_NAME="trace-events"
readonly TOPIC_PARTITIONS="6"
readonly TOPIC_REPLICATION_FACTOR="1"

docker compose -f "${REPO_ROOT}/docker/docker-compose.base.yml" exec -T kafka \
  /opt/kafka/bin/kafka-topics.sh \
  --bootstrap-server "${KAFKA_BOOTSTRAP}" \
  --create \
  --topic "${TOPIC_NAME}" \
  --partitions "${TOPIC_PARTITIONS}" \
  --replication-factor "${TOPIC_REPLICATION_FACTOR}" \
  --if-not-exists < /dev/null
