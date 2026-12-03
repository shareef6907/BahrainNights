#!/usr/bin/env python3
"""
IS PR #101's FIX ALREADY IN MAIN?

PR #101 fixes two defects in the run-history insert in
scripts/sync-cinema.ts:

  1. started_at was written as Date.now() - epoch milliseconds -
     into a timestamptz column, so every insert was rejected.
  2. agent_name is NOT NULL on agent_logs and was never set.

The file has changed on main by 121 lines since the branch point, so
the fix may already have been applied by someone else, or it may have
been overtaken.

This reads the CURRENT main version of the insert and reports what it
actually does.

Usage: python3 scripts/audit/check_pr101.py
"""
from __future__ import annotations

import re
import subprocess
import sys

REPO = 'BahrainNights'
BRANCH = 'origin/nova/fix-2026-11-25-cinema-run-history'
FILE = 'scripts/sync-cinema.ts'


def show(ref: str, label: str) -> str:
    result = subprocess.run(
        ['git', 'show', '%s:%s' % (ref, FILE)],
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        print('  %s: could not be read' % label)
        return ''
    print('  %s' % label)
    return result.stdout


def report(text: str, label: str) -> None:
    """What does the run-history insert do, in this version?"""
    if not text:
        return
    print('    the agent_logs insert:')
    # Find the insert into agent_logs.
    for match in re.finditer(
        r'.{0,400}agent_logs.{0,900}', text, re.DOTALL
    ):
        block = match.group(0)
        if 'insert' in block.lower():
            start = block.lower().find('insert')
            snippet = block[max(0, start - 200):start + 700]
            for line in snippet.splitlines()[:22]:
                print('      %s' % line.rstrip())
            print('')
            break

    print('    started_at is written as:')
    for match in re.finditer(r'started_at[^\n]*', text):
        print('      %s' % match.group(0).strip())
    print('')
    print('    agent_name is set:')
    found = False
    for match in re.finditer(r'agent_name[^\n]*', text):
        print('      %s' % match.group(0).strip())
        found = True
    if not found:
        print('      NOT SET ANYWHERE IN THE FILE')
    print('')


def main() -> None:
    print('=== PR #101: is the fix already in main? ===')
    print('')
    main_text = show('origin/main', 'THE CURRENT MAIN')
    report(main_text, 'main')
    print('  ' + '-' * 60)
    branch_text = show(BRANCH, 'THE PR BRANCH')
    report(branch_text, 'the branch')
    print('  ' + '-' * 60)
    print('  THE VERDICT')
    print('')
    if 'Date.now()' in main_text and 'started_at' in main_text:
        print('  main still writes started_at from Date.now(), so the')
        print('  epoch-milliseconds defect is STILL PRESENT on main and')
        print('  the fix is still needed.')
    elif 'agent_name' not in main_text:
        print('  main does not mention agent_name at all, which means')
        print('  the insert has been rewritten on main. The fix may be')
        print('  obsolete and must be read, not merged blind.')
    else:
        print('  main appears to already set started_at and agent_name,')
        print('  so the fix may already have landed by another route.')
        print('  Read the diff before deciding.')


if __name__ == '__main__':
    main()
