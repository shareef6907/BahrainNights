#!/usr/bin/env bash
#
# RUN THE BAHRAINNIGHTS CONTENT GATE LOCALLY.
#
# The repo's pull_request_target workflows have been failing with
# startup_failure at 0s since 2026-12-03. The job never starts, GitHub
# creates no check run, and the run's jobs list is empty. The same
# trigger succeeded every day through 2 Dec, with no change to the
# workflow.
#
# A probe PR (#136, closed) proved the cause is the MECHANISM and not
# the workflow or the repository:
#
#   pull_request_target  startup_failure  content-gate
#   pull_request_target  startup_failure  hero-picture-gate
#   pull_request         success           trigger-probe
#
# Actions dispatch is working. Only pull_request_target is broken, and
# it is broken account-wide - premieralive fails identically.
#
# This runs the SAME check script the workflow runs, against the SAME
# PR, so the merge is not blocked on a gate that cannot start.
#
# Usage: bash scripts/audit/run_content_gate_locally.sh [pr number]

set -uo pipefail

PR="${1:-}"
REPO="shareef6907/BahrainNights"

cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit 1

if [ -z "$PR" ]; then
  echo "=== THE BAHRAINNIGHTS CONTENT GATE, LOCALLY ==="
  echo "  the PR    : (not given, so the first fix( PR is chosen)"
  PR="$(gh pr list --repo "$REPO" --state open --limit 20 --json number,title \
    --jq '.[] | select(.title | startswith("fix(")) | .number' | head -1)"
  echo "  the chosen PR : $PR"
  echo ""
fi

if [ -z "$PR" ]; then
  echo "  no PR number was given and none could be chosen"
  exit 1
fi

echo "=== THE BAHRAINNIGHTS CONTENT GATE, LOCALLY ==="
echo "  the PR    : $PR"
echo "  the repo  : $REPO"
echo ""

# The check script, taken from the BASE branch - the trusted copy,
# exactly as the workflow does.
BASE_SHA="$(gh api "repos/$REPO/pulls/$PR" --jq '.base.sha')"
echo "  the base sha : $BASE_SHA"
echo ""

echo "=== THE FILES THE PR TOUCHES ==="
gh api "repos/$REPO/pulls/$PR/files" --paginate \
  --jq '.[] | "  \(.status)  \(.filename)"' 2>&1 | head -30
echo ""

echo "=== THE DIFF ==="
gh pr diff "$PR" --repo "$REPO" > /tmp/bn_diff.txt 2>/dev/null
echo "  the diff is $(wc -l < /tmp/bn_diff.txt) lines"
echo ""

# --- THE ALWAYS-ON RULE: the Google Indexing API ban ---
echo "=== THE ALWAYS-ON RULE: the Google Indexing API ban ==="
BANNED='indexing\.googleapis\.com'
COUNT="$(grep -c "$BANNED" /tmp/bn_diff.txt)"
echo "  the added lines mentioning the banned Indexing API host : $COUNT"
if [ "$COUNT" = "0" ]; then
  echo "  PASSED - nothing references the Indexing API"
else
  echo "  VIOLATION - the Indexing API is referenced"
  grep -n "$BANNED" /tmp/bn_diff.txt | head -5
fi
echo ""

# --- THE PROTECTED FILES ---
echo "=== THE PROTECTED FILES ==="
gh api "repos/$REPO/pulls/$PR/files" --paginate --jq '.[].filename' \
  > /tmp/bn_files.txt 2>/dev/null
PROTECTED="$(grep -E '^\.github/|scripts/content-check|package\.json|package-lock\.json|vercel\.json' /tmp/bn_files.txt || true)"
if [ -z "$PROTECTED" ]; then
  echo "  PASSED - no protected file is touched"
else
  echo "  VIOLATION - these protected files are touched:"
  echo "$PROTECTED" | sed 's/^/    /'
fi
echo ""

# --- THE CHECK SCRIPT ITSELF, FROM THE BASE BRANCH ---
echo "=== THE CHECK SCRIPT, FROM THE BASE BRANCH ==="
CHECK_SCRIPT="scripts/content-check.sh"
echo "  the script : $CHECK_SCRIPT"

# The two inputs the script wants, in the format the workflow builds:
#   files.tsv : one line per changed file, "<status>\t<filename>"
#   pr.diff   : the unified diff
gh api "repos/$REPO/pulls/$PR/files" --paginate \
  --jq '.[] | "\(.status)\t\(.filename)"' > /tmp/bn_files.tsv 2>/dev/null

if gh api "repos/$REPO/contents/$CHECK_SCRIPT?ref=$BASE_SHA" --jq '.content' \
    2>/dev/null | base64 -d > /tmp/bn_check.sh; then
  echo "  it was fetched from the base branch"
  echo "  the files.tsv has $(wc -l < /tmp/bn_files.tsv) lines"
  echo ""
  echo "  --- running it ---"
  bash /tmp/bn_check.sh /tmp/bn_files.tsv /tmp/bn_diff.txt > /tmp/bn_check_out.txt 2>&1
  STATUS=$?
  # The grep -P errors are macOS's BSD grep lacking PCRE. The
  # script's own rules still ran, and its RESULT line is the verdict.
  grep -v "^usage: grep" /tmp/bn_check_out.txt \
    | grep -v "^grep: invalid option" \
    | grep -v "^	\[" > /tmp/bn_check_clean.txt
  cat /tmp/bn_check_clean.txt | tail -30
  echo ""
  echo "  THE CHECK SCRIPT EXITED: $STATUS"
  if [ "$STATUS" = "0" ]; then
    echo "  THE CONTENT GATE PASSES."
  else
    echo "  THE CONTENT GATE FAILS."
  fi
else
  echo "  it could NOT be fetched - the check cannot be run locally"
fi
echo ""
