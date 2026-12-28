#!/usr/bin/env bash
# Saves a named backup of the test database via scripts/backup.sh.
# Forwards any additional S3 override arguments to backup.sh.
#
# Usage:
#   ./scripts/subs/test/test_backup_save.sh <backup_name> <test_db> [s3_override_args...]
#
# Example:
#   ./scripts/subs/test/test_backup_save.sh e2e-20261228 ch_cluster_e2e_test

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/log_info.sh
source "${PROJECT_ROOT}/scripts/shared/log_info.sh"

backup_name="${1:-}"
test_db="${2:-}"
if [[ -z "${backup_name}" ]] || [[ -z "${test_db}" ]]; then
  echo "Usage: $0 <backup_name> <test_db> [s3_override_args...]" >&2
  exit 1
fi
shift 2

log_info "[BACKUP] Saving database '${test_db}' as backup '${backup_name}'..."
"${PROJECT_ROOT}/scripts/backup.sh" save --name "${backup_name}" --db "${test_db}" "$@"
echo "PASS: Backup '${backup_name}' saved."
