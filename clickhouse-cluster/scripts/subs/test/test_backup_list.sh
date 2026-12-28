#!/usr/bin/env bash
# Lists backups via scripts/backup.sh and asserts that the expected backup name is present.
# Forwards any additional S3 override arguments to backup.sh.
#
# Usage:
#   ./scripts/subs/test/test_backup_list.sh <expected_backup_name> [s3_override_args...]
#
# Example:
#   ./scripts/subs/test/test_backup_list.sh e2e-20261228

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

expected_backup_name="${1:-}"
if [[ -z "${expected_backup_name}" ]]; then
  echo "Usage: $0 <expected_backup_name> [s3_override_args...]" >&2
  exit 1
fi
shift

log_info "[LIST BACKUPS] Listing backups and verifying '${expected_backup_name}' exists..."
list_output="$("${PROJECT_ROOT}/scripts/backup.sh" list "$@")"
printf '%s\n' "${list_output}"

if ! printf '%s\n' "${list_output}" | grep -Eq "^${expected_backup_name}[[:space:]]"; then
  echo "FAIL: Expected backup '${expected_backup_name}' was not found in backup list output." >&2
  exit 1
fi

echo "PASS: Backup '${expected_backup_name}' listed in S3."
