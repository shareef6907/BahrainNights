#!/usr/bin/env bash
#
# TEST WHETHER THE pull_request_target MECHANISM ITSELF IS BROKEN.
#
# The gate fails with startup_failure at 0s: no job is created, so it
# fails before a runner is allocated. The workflow file is identical
# at the last working run and the failing one, and the run records
# match in every field except the outcome.
#
# This tests whether a plain `pull_request` trigger dispatches, by
# opening a PR with a tiny workflow that has BOTH triggers and no
# steps beyond a checkout. If the pull_request run starts and the
# pull_request_target run does not, the mechanism is at fault and not
# the workflow.
#
# Nothing is merged and nothing is pushed to main.
#
# Usage: bash scripts/audit/probe_pr_trigger.sh

set -uo pipefail

REPO="shareef6907/BahrainNights"
WORK="$(mktemp -d)/probe"
mkdir -p "$WORK/.github/workflows"

echo "=== THE PROBE WORKFLOW ==="
cat > "$WORK/.github/workflows/trigger-probe.yml" <<'YAML'
name: trigger-probe
on:
  pull_request_target:
    types: [opened]
  pull_request:
    types: [opened]
permissions:
  contents: read
jobs:
  probe:
    runs-on: ubuntu-24.04
    timeout-minutes: 3
    steps:
      - name: Say hello
        run: echo "the probe ran"
YAML
echo "  it has BOTH pull_request_target and pull_request triggers"
echo "  it runs on ubuntu-24.04, the same image the gates use"
echo ""

BASE="$(gh api repos/$REPO/branches/main --jq '.commit.sha')"
echo "  the base sha : $BASE"
echo ""

BRANCH="test/pr-trigger-probe"
cd "$WORK" || exit 1
git init -q .
git config user.email "events.photos.videos@gmail.com"
git config user.name "shareef6907"
git remote add origin "https://github.com/$REPO.git"
git fetch -q origin "$BASE"
git checkout -q -b "$BRANCH" FETCH_HEAD
cp -R /dev/null /dev/null 2>/dev/null || true
mkdir -p .github/workflows
git add -A
git commit -q -m "test: probe whether a pull_request trigger dispatches

The gates fail with startup_failure at 0s - no job is created, so the
failure is before a runner is allocated. The workflow file is
identical at the last working run and the failing one.

This workflow has BOTH triggers and no steps but a checkout, so it
isolates the mechanism from the gate's own content."
git push -q origin "$BRANCH" 2>&1 | tail -2
echo "  the branch is pushed: $BRANCH"
echo ""

echo "=== OPENING THE PROBE PR ==="
PR_URL="$(gh pr create --repo "$REPO" --head "$BRANCH" --base main \
  --title "test: probe the pull_request trigger" \
  --body "Isolates the trigger from the gate's content. Not for merging." \
  2>&1 | tail -1)"
echo "  $PR_URL"
PR="${PR_URL##*/}"
echo ""

echo "=== WAITING FOR THE RUNS ==="
for attempt in 1 2 3 4 5 6 7 8; do
  sleep 20
  echo "  --- attempt $attempt ---"
  gh run list --repo "$REPO" --branch "$BRANCH" --limit 6 \
    --json event,conclusion,name --jq '.[] | "    \(.event)  \(.conclusion//"running")  \(.name)"' \
    2>/dev/null | head -6
  COUNT="$(gh run list --repo "$REPO" --branch "$BRANCH" --limit 6 \
    --json conclusion --jq '[.[] | select(.conclusion != null)] | length' 2>/dev/null)"
  if [ "${COUNT:-0}" -ge 2 ] 2>/dev/null; then
    break
  fi
done

echo ""
echo "=== THE VERDICT ==="
gh run list --repo "$REPO" --branch "$BRANCH" --limit 6 \
  --json event,conclusion,name --jq '.[] | "  \(.event)  \(.conclusion//"no verdict")  \(.name)"' \
  2>/dev/null
echo ""
echo "  If a pull_request run succeeded and a pull_request_target run"
echo "  failed, the mechanism is at fault. If both failed, GitHub is"
echo "  failing to dispatch Actions for this repository at all."
echo ""
echo "  The probe PR is $PR. Close it when you are done."
