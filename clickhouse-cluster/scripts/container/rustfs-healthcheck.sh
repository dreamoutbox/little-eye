#!/bin/sh
# Healthcheck script mounted into the RustFS container.
# Verifies both the S3 API and web console health endpoints respond successfully.
#
# Usage:
#   /usr/local/bin/rustfs-healthcheck.sh

set -eu

curl -fsS http://127.0.0.1:9000/health >/dev/null
curl -fsS http://127.0.0.1:9001/rustfs/console/health >/dev/null
