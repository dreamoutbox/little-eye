#!/bin/sh
# Generates /usr/share/nginx/html/runtime-config.js for the dashboard container
# from the API_BASE_URL environment variable at container startup.
#
# Usage (executed automatically by nginx:alpine entrypoint):
#   API_BASE_URL=http://203.0.113.10:3002 /docker-entrypoint.d/40-runtime-config.sh

set -eu

output_path="${RUNTIME_CONFIG_PATH:-/usr/share/nginx/html/runtime-config.js}"
raw_url="${API_BASE_URL:-}"
escaped_url="$(printf '%s' "${raw_url}" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"

if [ -n "${raw_url}" ]; then
  printf 'window.__LITTLE_EYE_CONFIG__ = { apiBaseUrl: "%s" };\n' "${escaped_url}" > "${output_path}"
else
  printf 'window.__LITTLE_EYE_CONFIG__ = {};\n' > "${output_path}"
fi
