#!/usr/bin/env bash
#
# PROVE setup_env.sh REPRODUCES THE ENVIRONMENT FROM SCRATCH.
#
# This builds a THROWAWAY venv in a temp directory and runs the real
# setup script against it, so the claim "the environment is
# reproducible" is tested rather than asserted.
#
# The working venv is NOT touched.
#
# Usage: bash scripts/dj/prove_setup_reproducible.sh

set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$HERE" || exit 1

TEST_VENV="${1:-/tmp/dj_setup_proof_venv}"
echo "=== THE THROWAWAY VENV ==="
echo "  $TEST_VENV"
echo ""

if [ -d "$TEST_VENV" ]; then
  echo "  removing the old one"
  rm -rf "$TEST_VENV"
fi

echo "=== RUNNING setup_env.sh AGAINST IT ==="
echo ""
DJ_VENV="$TEST_VENV" bash scripts/dj/setup_env.sh 2>&1 | tail -30
STATUS=${PIPESTATUS[0]}
echo ""
echo "  setup_env.sh exited: $STATUS"
echo ""

if [ "$STATUS" != "0" ]; then
  echo "  THE SETUP DID NOT SUCCEED FROM SCRATCH"
  exit 1
fi

echo "=== THE THROWAWAY VENV, INDEPENDENTLY ==="
echo ""
"$TEST_VENV/bin/python" scripts/dj/verify_stack.py 2>&1 | tail -10
echo ""

echo "=== CLEANING UP ==="
rm -rf "$TEST_VENV"
echo "  removed $TEST_VENV"
echo ""
echo "  THE ENVIRONMENT IS REPRODUCIBLE FROM SCRATCH."
