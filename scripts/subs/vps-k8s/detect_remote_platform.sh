#!/usr/bin/env bash
# Detects the target VPS CPU architecture over SSH and prints the corresponding
# Docker build platform (e.g. linux/amd64 or linux/arm64).
#
# Usage:
#   VPS_USER=root VPS_IP=203.0.113.10 VPS_KEY=~/.ssh/id_ed25519 \
#     ./scripts/subs/vps-k8s/detect_remote_platform.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

# shellcheck source=../../shared/run_vps_ssh.sh
source "${REPO_ROOT}/scripts/shared/run_vps_ssh.sh"

remote_arch="$(run_vps_ssh 'uname -m' < /dev/null | tr -d '\r\n')"

case "${remote_arch}" in
  x86_64|amd64)
    echo "linux/amd64"
    ;;
  aarch64|arm64)
    echo "linux/arm64"
    ;;
  *)
    echo "Error: Unsupported remote CPU architecture '${remote_arch}'. Specify --platform explicitly." >&2
    exit 1
    ;;
esac
