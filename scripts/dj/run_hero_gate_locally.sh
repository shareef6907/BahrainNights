#!/usr/bin/env bash
#
# RUN THE HERO PICTURE GATE LOCALLY.
#
# WHY
# ---
# The repo's two `pull_request_target` workflows have been failing with
# `startup_failure` at 0s since 2026-12-03 05:02 - see the note in
# scripts/dj/run_content_gate_locally.sh. `schedule` and
# `workflow_dispatch` runs still succeed, so Actions itself is healthy;
# it is the `pull_request_target` trigger that is broken on this
# account.
#
# The hero gate checks the LIVE production heroes, so it does not need
# the PR at all - it needs the production site and a browser. This runs
# it directly.
#
# It is NOT a substitute for the CI gate being restored - the CI gate is
# the one that protects every future PR automatically. This only keeps
# the check on the record while the trigger is broken.
#
# Usage: bash scripts/dj/run_hero_gate_locally.sh
set -euo pipefail

echo "=== THE HERO PICTURE GATE, RUN LOCALLY ==="
echo "  against the live production heroes"
echo ''

bash scripts/audit/hero-picture-gate.sh
