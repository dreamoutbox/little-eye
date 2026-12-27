#!/usr/bin/env bash
# Shared helper: generates a cryptographically random lowercase hex secret.
#
# Usage (sourced by scripts):
#   source "${REPO_ROOT}/scripts/shared/generate_hex_secret.sh"
#   secret="$(generate_hex_secret 24)"

# Prints a random hex string of 2 * byte_length characters using openssl or /dev/urandom.
# Params:
#   $1 - byte_length: number of random bytes to generate
generate_hex_secret() {
  local byte_length="${1:?byte_length is required}"

  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "${byte_length}"
    return
  fi

  od -An -N "${byte_length}" -tx1 /dev/urandom | tr -d ' \n'
}
