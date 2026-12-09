#!/usr/bin/env bash
set -euo pipefail

/opt/kafka/bin/kafka-topics.sh \
  --bootstrap-server kafka:29092 \
  --create \
  --topic trace-events \
  --partitions 6 \
  --replication-factor 1 \
  --if-not-exists
