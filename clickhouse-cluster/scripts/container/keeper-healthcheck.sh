#!/usr/bin/env bash
# Healthcheck script mounted into ClickHouse Keeper containers.
# Sends the 4-letter "ruok" command over TCP to port 9181 and verifies "imok".
#
# Usage:
#   /usr/local/bin/keeper-healthcheck.sh

set -euo pipefail

readonly KEEPER_HOST="127.0.0.1"
readonly KEEPER_PORT="9181"
readonly EXPECTED_REPLY="imok"

exec 3<>"/dev/tcp/${KEEPER_HOST}/${KEEPER_PORT}"
printf 'ruok' >&3
response=""
IFS= read -r -t 2 response <&3 || true
exec 3<&-

if [[ "${response}" != "${EXPECTED_REPLY}" ]]; then
  echo "Unexpected keeper reply: ${response}" >&2
  exit 1
fi
