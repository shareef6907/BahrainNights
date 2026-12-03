#!/usr/bin/env bash
#
# ARE THE TWO STALE CINEMA PRs STILL RELEVANT?
#
# PR #100 and PR #101 are single-commit fixes from 25 November. They
# are 31 commits behind main, so the question is whether the files
# they touch have changed on main since the branch point.
#
# If the file has NOT changed, the fix applies cleanly and is still
# worth merging. If it HAS changed, the fix may be obsolete or may
# need rebasing.
#
# Usage: bash scripts/audit/check_stale_cinema_prs.sh

set -uo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit 1

for entry in \
  "PR #100|fix/cinema-monitor-film-identity-2026-11-25|scripts/verify-cinema-freshness.mjs" \
  "PR #101|nova/fix-2026-11-25-cinema-run-history|scripts/sync-cinema.ts"
do
  label="${entry%%|*}"
  rest="${entry#*|}"
  branch="${rest%%|*}"
  file="${rest#*|}"

  echo "=== $label ==="
  echo "  the branch : $branch"
  echo "  the file   : $file"

  BASE="$(git merge-base origin/main "origin/$branch" 2>/dev/null)"
  if [ -z "$BASE" ]; then
    echo "  the merge base could not be found"
    echo ""
    continue
  fi
  echo "  the merge base : ${BASE:0:8}"

  # Has the file changed on main since the branch point?
  CHANGED="$(git diff --name-only "$BASE" origin/main -- "$file" 2>/dev/null)"
  if [ -z "$CHANGED" ]; then
    echo "  THE FILE HAS NOT CHANGED ON MAIN since the branch point."
    echo "  So the fix applies cleanly and is still worth merging."
  else
    echo "  THE FILE HAS CHANGED ON MAIN since the branch point:"
    echo "$CHANGED" | sed 's/^/    /'
    echo "  The diff on main since the branch point:"
    git diff --stat "$BASE" origin/main -- "$file" 2>/dev/null | tail -2 | sed 's/^/    /'
    echo "  So the fix may be obsolete. It needs reading before it merges."
  fi

  # And does the fix still describe the current problem?
  echo ""
  echo "  THE FIX'S OWN COMMIT MESSAGE:"
  git log -1 --format='    %s%n    %b' "origin/$branch" 2>/dev/null | head -18
  echo ""
done
