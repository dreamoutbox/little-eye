#!/usr/bin/env bash
# Installs native system build dependencies required to compile rdkafka on Ubuntu CI runners.
#
# Usage:
#   ./scripts/subs/ci/install_rust_build_deps.sh
#
# Examples:
#   ./scripts/subs/ci/install_rust_build_deps.sh

set -euo pipefail

sudo apt-get update
sudo apt-get install -y --no-install-recommends \
  cmake \
  g++ \
  pkg-config \
  libssl-dev
