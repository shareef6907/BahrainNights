#!/usr/bin/env bash
#
# RUN THE CONTENT GATE LOCALLY, EXACTLY AS CI WOULD.
#
# WHY THIS EXISTS
# ---------------
# The repo's two `pull_request_target` workflows (content-gate and
# hero-picture-gate) have been failing with `startup_failure` at 0s
# since 2026-12-03 05:02. `startup_failure` means the job never started,
# and GitHub creates no check run for it at all.
#
# It is NOT a problem with the workflows or with any branch:
#
#   - `schedule` and `workflow_dispatch` runs still SUCCEED
#     (Cinema Sync 01:54, SEO Agent 01:34, expiry-guard dispatch 05:26)
#   - the workflow files on the branch are byte-identical to main
#   - an EMPTY commit on a CLEAN branch cut from main fails identically
#
# So it is a GitHub Actions infrastructure fault with the
# `pull_request_target` trigger on this account. It is external, it
# affects every PR, and it is not something a code change fixes.
#
# This script runs the SAME check script with the SAME inputs the
# workflow builds, so the gate's verdict is on the record while the
# trigger is broken. It reads the PR through the GitHub API and the git
# objects only, and it executes nothing from the PR branch.
#
# Usage: bash scripts/dj/run_content_gate_locally.sh <pr-number>
set -euo pipefail

PR="${1:-131}"
REPO="shareef6907/BahrainNights"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "=== THE CONTENT GATE, RUN LOCALLY (PR#$PR) ==="
echo "  the CI trigger for this gate is broken; see the note in this file"
echo ''

# The base sha, exactly as the workflow uses it.
BASE_SHA="$(gh api "repos/$REPO/pulls/$PR" --jq '.base.sha')"
HEAD_REF="$(gh api "repos/$REPO/pulls/$PR" --jq '.head.ref')"
echo "  base sha : $BASE_SHA"
echo "  head ref : $HEAD_REF"
echo ''

# The file list, exactly as the workflow builds it.
gh api "repos/$REPO/pulls/$PR/files" --paginate \
  --jq '.[] | [.status, .filename] | @tsv' > "$WORK/files.tsv"

# The diff. The workflow prefers `gh pr diff` and falls back to a
# three-dot git diff. This does the same, in the same order.
if ! gh pr diff "$PR" --repo "$REPO" > "$WORK/pr.diff" 2> "$WORK/pr.diff.err"; then
  echo "  gh pr diff failed; rebuilding the diff from git."
  cat "$WORK/pr.diff.err"
  git fetch --no-tags --quiet --deepen=200 origin \
    "+refs/pull/$PR/head:refs/remotes/pr/head" || true
  MERGE_BASE="$(git merge-base "$BASE_SHA" refs/remotes/pr/head || true)"
  if [ -z "$MERGE_BASE" ]; then
    echo "  ::error::could not compute a merge-base for the PR"
    exit 1
  fi
  git diff --no-color "$MERGE_BASE" refs/remotes/pr/head > "$WORK/pr.diff"
fi

echo "  files listed: $(wc -l < "$WORK/files.tsv")"
echo "  diff lines:   $(wc -l < "$WORK/pr.diff")"
echo ''

echo "--- THE CONTENT RULES ---"
bash scripts/content-check.sh "$WORK/files.tsv" "$WORK/pr.diff" "$HEAD_REF"
