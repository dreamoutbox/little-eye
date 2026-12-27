#!/usr/bin/env bash
# Updates version and appVersion in charts/little-eye-operator/Chart.yaml.
#
# Usage:
#   ./scripts/subs/release/bump_helm_version.sh <next-version>
#
# Examples:
#   ./scripts/subs/release/bump_helm_version.sh 0.1.1

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/log_info.sh
source "${REPO_ROOT}/scripts/shared/log_info.sh"

next_version="${1:-}"
if [[ -z "${next_version}" ]]; then
  echo "Usage: $0 <next-version>" >&2
  exit 1
fi

chart_yaml="${REPO_ROOT}/charts/little-eye-operator/Chart.yaml"
tmp_file="$(mktemp)"
trap 'rm -f "${tmp_file}"' EXIT

log_info "Updating charts/little-eye-operator/Chart.yaml to ${next_version}..."
awk -v version="${next_version}" '
  BEGIN { updated_version = 0; updated_app = 0 }
  /^version:/ { print "version: " version; updated_version = 1; next }
  /^appVersion:/ { print "appVersion: \"" version "\""; updated_app = 1; next }
  { print }
  END { if (!updated_version || !updated_app) exit 1 }
' "${chart_yaml}" > "${tmp_file}"

mv "${tmp_file}" "${chart_yaml}"
