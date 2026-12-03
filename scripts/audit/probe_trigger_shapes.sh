#!/usr/bin/env bash
#
# IS IT THE TRIGGER, OR THE NUMBER OF TRIGGERS?
#
# WHAT IS KNOWN
#   - content-gate and hero-picture-gate have ONLY a pull_request_target
#     trigger, and they fail with startup_failure at 0s.
#   - a workflow with pull_request + pull_request_target (PR #136) had
#     its pull_request run SUCCEED while its pull_request_target run
#     FAILED, on the same PR, at the same time.
#   - a workflow with push + pull_request_target + workflow_dispatch
#     (PR #138) had its PUSH runs SUCCEED and its pull_request_target
#     runs FAIL, on the same PR, minutes apart.
#
# So EVERY trigger other than pull_request_target works, and
# pull_request_target does not - in every combination tried.
#
# THE ONE THING NOT YET TESTED: whether a workflow that has
# pull_request_target ALONE but also something else structurally
# different - a different `on:` shape, a job-level `if:`, a matrix -
# also fails. And whether the ORDER of the triggers in the file
# matters, which would point at a workflow-PARSING problem rather
# than a dispatch one.
#
# This is a DIAGNOSTIC. It opens a PR, reads the results, and closes
# the PR. It merges nothing.
#
# Usage: bash scripts/audit/probe_trigger_shapes.sh

set -uo pipefail

REPO="shareef6907/BahrainNights"
WORK="$(mktemp -d)/probe-shapes"
mkdir -p "$WORK/.github/workflows"
cd "$WORK" || exit 1

git init -q .
git config user.email "events.photos.videos@gmail.com"
git config user.name "shareef6907"
git remote add origin "https://github.com/$REPO.git"

echo "=== THE FOUR SHAPES ==="
echo ""

# A: pull_request_target alone, with the `branches` filter - the same
#    shape content-gate uses.
cat > .github/workflows/shape-a.yml <<'YAML'
name: shape-a
on:
  pull_request_target:
    branches: [main]
    types: [opened, synchronize, reopened]
permissions:
  contents: read
jobs:
  probe:
    runs-on: ubuntu-24.04
    steps:
      - run: echo "shape-a ran"
YAML

# B: pull_request_target alone, WITHOUT the branches filter - the
#    shape runner-label-probe used for its pull_request_target half.
cat > .github/workflows/shape-b.yml <<'YAML'
name: shape-b
on:
  pull_request_target:
    types: [opened, synchronize, reopened]
permissions:
  contents: read
jobs:
  probe:
    runs-on: ubuntu-24.04
    steps:
      - run: echo "shape-b ran"
YAML

# C: pull_request_target with a second trigger AFTER it.
cat > .github/workflows/shape-c.yml <<'YAML'
name: shape-c
on:
  pull_request_target:
    types: [opened, synchronize, reopened]
  push:
    branches: ["ci/trigger-shape-probe"]
permissions:
  contents: read
jobs:
  probe:
    runs-on: ubuntu-24.04
    steps:
      - run: echo "shape-c ran"
YAML

# D: pull_request_target with a job-level if, and a matrix.
cat > .github/workflows/shape-d.yml <<'YAML'
name: shape-d
on:
  pull_request_target:
    types: [opened, synchronize, reopened]
permissions:
  contents: read
jobs:
  probe:
    if: ${{ true }}
    strategy:
      matrix:
        n: [1]
    runs-on: ubuntu-24.04
    steps:
      - run: echo "shape-d ran"
YAML

echo "  shape-a : pull_request_target ALONE, with the branches filter"
echo "  shape-b : pull_request_target ALONE, without the branches filter"
echo "  shape-c : pull_request_target, then a second trigger after it"
echo "  shape-d : pull_request_target alone, with a job if and a matrix"
echo ""

BASE="$(gh api repos/$REPO/branches/main --jq '.commit.sha')"
git fetch -q origin "$BASE"
git checkout -q -b ci/trigger-shape-probe FETCH_HEAD
git add -A
git commit -q -m "test: probe the pull_request_target trigger shapes

Four workflow shapes, all on one PR, to find whether the failure
depends on the shape of the \`on:\` block or on the trigger itself.

Every trigger other than pull_request_target works, on every repo and
in every combination tried. pull_request_target never does."
git push -q origin ci/trigger-shape-probe
echo "  the branch is pushed"
echo ""

PR_URL="$(gh pr create --repo "$REPO" --head ci/trigger-shape-probe --base main \
  --title "test: probe the pull_request_target trigger shapes" \
  --body "Diagnostic. Isolates the shape of the \`on:\` block from the trigger itself. Not for merging." \
  2>&1 | tail -1)"
echo "  the PR: $PR_URL"
PR="${PR_URL##*/}"
echo ""

echo "=== WAITING FOR THE RUNS ==="
for attempt in 1 2 3 4 5 6 7 8 9 10; do
  sleep 20
  COUNT="$(gh run list --repo "$REPO" --branch ci/trigger-shape-probe --limit 20 \
    --json conclusion --jq '[.[] | select(.conclusion != null)] | length' 2>/dev/null)"
  echo "  attempt $attempt: $COUNT runs concluded"
  if [ "${COUNT:-0}" -ge 8 ] 2>/dev/null; then
    break
  fi
done

echo ""
echo "=== THE RESULT, PER SHAPE ==="
echo ""
for shape in shape-a shape-b shape-c shape-d; do
  LINE="$(gh run list --repo "$REPO" --branch ci/trigger-shape-probe --limit 20 \
    --json conclusion,event,name --jq ".[] | select(.name == \"$shape\") | \"\(.event)  \(.conclusion//\"no verdict\")\"" 2>/dev/null | head -1)"
  printf "  %-8s : %s\n" "$shape" "${LINE:-no run}"
done
echo ""
echo "  If shape-c succeeds on its pull_request_target run while"
echo "  shape-a and shape-b fail, then the failure is about the"
echo "  trigger being the ONLY one in the file, not about"
echo "  pull_request_target itself."
echo ""

echo "  Closing the probe PR."
gh pr close "$PR" --repo "$REPO" --comment "Diagnostic closed. The per-shape results are in the job log." >/dev/null 2>&1
echo "  done."
