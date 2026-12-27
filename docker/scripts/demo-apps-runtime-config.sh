#!/bin/sh
# Generates /usr/share/nginx/html/runtime-config.js and renders the nginx config
# for the demo-apps container from INGEST_ENDPOINT and INGEST_UPSTREAM at startup.
#
# Usage (executed automatically by nginx:alpine entrypoint):
#   INGEST_ENDPOINT=/v1/trace INGEST_UPSTREAM=http://ingest-server:3001 \
#     /docker-entrypoint.d/40-runtime-config.sh

set -eu

output_path="${RUNTIME_CONFIG_PATH:-/usr/share/nginx/html/runtime-config.js}"
nginx_template="${NGINX_TEMPLATE_PATH:-/etc/nginx/demo-apps.conf.template}"
nginx_output="${NGINX_OUTPUT_PATH:-/etc/nginx/conf.d/default.conf}"

raw_endpoint="${INGEST_ENDPOINT:-/v1/trace}"
escaped_endpoint="$(printf '%s' "${raw_endpoint}" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"
printf 'window.__LITTLE_EYE_CONFIG__ = { ingestEndpoint: "%s" };\n' "${escaped_endpoint}" > "${output_path}"

raw_upstream="${INGEST_UPSTREAM:-http://ingest-server:3001}"
# Strip trailing slashes so nginx forwards the original request URI verbatim.
export INGEST_UPSTREAM="${raw_upstream%/}"

if [ -f "${nginx_template}" ]; then
  # shellcheck disable=SC2016
  envsubst '${INGEST_UPSTREAM}' < "${nginx_template}" > "${nginx_output}"
fi
