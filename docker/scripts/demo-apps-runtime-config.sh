#!/bin/sh
# Generates /usr/share/nginx/html/runtime-config.js and renders the nginx config
# for the demo-apps container from INGEST_ENDPOINT, INGEST_UPSTREAM, and container DNS.
#
# Usage (executed automatically by nginx:alpine entrypoint):
#   INGEST_ENDPOINT=/v1/trace INGEST_UPSTREAM=http://ingest-server:3001 \
#     /docker-entrypoint.d/40-runtime-config.sh

set -eu

output_path="${RUNTIME_CONFIG_PATH:-/usr/share/nginx/html/runtime-config.js}"
nginx_template="${NGINX_TEMPLATE_PATH:-/etc/nginx/demo-apps.conf.template}"
nginx_output="${NGINX_OUTPUT_PATH:-/etc/nginx/conf.d/default.conf}"
resolv_conf="${RESOLV_CONF_PATH:-/etc/resolv.conf}"

raw_endpoint="${INGEST_ENDPOINT:-/v1/trace}"
escaped_endpoint="$(printf '%s' "${raw_endpoint}" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"
printf 'window.__LITTLE_EYE_CONFIG__ = { ingestEndpoint: "%s" };\n' "${escaped_endpoint}" > "${output_path}"

raw_upstream="${INGEST_UPSTREAM:-http://ingest-server:3001}"
# Strip trailing slashes so nginx forwards the original request URI verbatim.
export INGEST_UPSTREAM="${raw_upstream%/}"

dns_resolver="${NGINX_DNS_RESOLVER:-}"
if [ -z "${dns_resolver}" ] && [ -r "${resolv_conf}" ]; then
  dns_resolver="$(awk '/^[[:space:]]*nameserver[[:space:]]+/ { print $2; exit }' "${resolv_conf}")"
fi
if [ -z "${dns_resolver}" ]; then
  dns_resolver="127.0.0.11"
fi

# Wrap bare IPv6 addresses in brackets as required by nginx's resolver directive.
case "${dns_resolver}" in
  \[*\]) ;;
  *:*) dns_resolver="[${dns_resolver}]" ;;
esac
export NGINX_DNS_RESOLVER="${dns_resolver}"

if [ -f "${nginx_template}" ]; then
  # shellcheck disable=SC2016
  envsubst '${INGEST_UPSTREAM} ${NGINX_DNS_RESOLVER}' < "${nginx_template}" > "${nginx_output}"
fi
