/**
 * THE PLATINUMLIST SYNC ALERT - THE REGRESSION TEST.
 *
 * THE DEFECT THIS PREVENTS
 * -------------------------
 *
 * The Platinumlist Sync runs every four hours. On 10 December 2026 it
 * failed on EVERY run from 02:27Z onward, and nobody noticed for more
 * than half a day. The workflow printed a red emoji and exited 1, and
 * that was the entire reporting mechanism: a scheduled job that fails
 * repeatedly and nobody reads.
 *
 * It was worse than one broken feed. The nightly SEO/indexing cron and
 * the sitemap check both read the database, so while the sync was dead
 * they were measuring a FROZEN dataset and reporting it as current.
 *
 * The fix is a step that opens (or updates) a GitHub issue when the
 * sync fails. This test proves that step exists AND that its logic is
 * correct.
 *
 * WHY THE LOGIC IS TESTED AND NOT JUST THE FILE
 * ----------------------------------------------
 *
 * "The workflow file contains the word 'issue'" is not proof that the
 * alert fires. The parts that can be wrong are all in the shell:
 *
 *   - it must run on failure, not only on a clean exit
 *   - it must not open a new issue every four hours, because a sync
 *     that stays broken for two days would produce a dozen identical
 *     issues that nobody can triage
 *   - a broken alert must never fail the job a second time and mask
 *     the ORIGINAL error, which is the one that matters
 *
 * So the test extracts the step's shell script from the workflow, runs
 * it against a MOCK `gh` on the PATH, and asserts on what the mock was
 * asked to do. The mock records every call; the assertions are about
 * those calls.
 *
 * The test reads files as text and never imports application code, so
 * it cannot break the build it is guarding - the same rule that the
 * cross-boundary import guard learned the hard way.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.join(process.cwd(), '.github', 'workflows');
const WORKFLOW = path.join(ROOT, 'platinumlist-sync.yml');

const workflow = fs.readFileSync(WORKFLOW, 'utf8');

/** The extracted shell is computed lazily, so a workflow that has lost
 * the alert step fails ONE test with a clear message instead of
 * throwing during module load and taking the whole file down. */
let cachedShell: string | null = null;
function shell(): string {
  if (cachedShell === null) cachedShell = alertStepShell();
  return cachedShell;
}

/**
 * Pull the `run:` body of the alert step out of the workflow.
 *
 * The workflow is parsed as TEXT, not as YAML: the repo has no YAML
 * parser dependency, and adding one for a test would be a heavier
 * change than the thing being tested.
 */
function alertStepShell(): string {
  const lines = workflow.split('\n');

  // Find the step whose name is the alert step.
  let stepStart = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/- name: Open or update an alert issue/.test(lines[i])) {
      stepStart = i;
      break;
    }
  }
  assert.notEqual(stepStart, -1, 'the alert step is missing from the workflow');

  // Its `if:` condition must be on the step.
  const ifLine = lines.slice(stepStart, stepStart + 4).find((l) => /^\s*if:/.test(l));
  assert.ok(ifLine, 'the alert step has no if: condition');

  // The `run: |` block starts at the first line after it.
  const runIdx = lines.findIndex(
    (l, i) => i > stepStart && /^\s*run:\s*\|\s*$/.test(l),
  );
  assert.notEqual(runIdx, -1, 'the alert step has no run: block');

  // The block ends at the next line that is not indented further than
  // the `run:` key itself.
  const indentOfRun = (lines[runIdx].match(/^\s*/) as RegExpMatchArray)[0].length;
  const body: string[] = [];
  for (let i = runIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') {
      body.push('');
      continue;
    }
    const indent = (line.match(/^\s*/) as RegExpMatchArray)[0].length;
    if (indent <= indentOfRun) break;
    body.push(line.slice(indentOfRun + 2));
  }
  return body.join('\n');
}



/**
 * Build a mock `gh` that records its arguments into a log file.
 *
 * The mock has to be FAITHFUL about `--jq`: the real `gh` applies the
 * jq expression to the JSON it fetched and prints the RESULT, not the
 * JSON. A mock that just prints the raw JSON would test a different
 * program than the one that ships - which is exactly how a guard ends
 * up proving nothing.
 *
 * So the mock pipes its JSON through the real `jq` with the same
 * expression it was given. jq is on the ubuntu-24.04 runner image
 * (jq 1.7), and `assertJqAvailable()` below makes the dependency
 * explicit rather than letting it fail as a confusing empty result.
 */
function mockGh(logFile: string, listOutput: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-mock-'));
  const gh = path.join(dir, 'gh');
  fs.writeFileSync(
    gh,
    `#!/bin/bash
echo "$@" >> "${logFile}"

if [ "$1" = "issue" ] && [ "$2" = "list" ]; then
  FILTER=""
  prev=""
  for arg in "$@"; do
    if [ "$prev" = "--jq" ]; then
      FILTER="$arg"
    fi
    prev="$arg"
  done
  if [ -n "$FILTER" ]; then
    echo '${listOutput.replace(/'/g, "'\\''")}' | jq -r "$FILTER"
  else
    echo '${listOutput.replace(/'/g, "'\\''")}'
  fi
fi
exit 0
`,
    { mode: 0o755 },
  );
  return dir;
}

function runAlert(env: Record<string, string>): { log: string; stdout: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alert-run-'));
  const logFile = path.join(dir, 'calls.log');
  const ghDir = mockGh(logFile, env.MOCK_LIST_OUTPUT ?? '[]');
  const stdout = execFileSync('bash', ['-c', shell()], {
    env: {
      ...process.env,
      PATH: `${ghDir}:${process.env.PATH}`,
      GH_TOKEN: 'test-token',
      GH_REPO: 'shareef6907/BahrainNights',
      RUN_ID: '12345',
      RUN_URL: 'https://github.com/shareef6907/BahrainNights/actions/runs/12345',
      MOCK_LIST_OUTPUT: env.MOCK_LIST_OUTPUT ?? '[]',
    },
    encoding: 'utf8',
  });
  const log = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
  return { log, stdout };
}

// ---------------------------------------------------------------------
// The structural rules.
// ---------------------------------------------------------------------

test('jq is available to emulate `gh --jq`', () => {
  // The mock below pipes the issue list through real `jq` so it
  // evaluates the workflow's OWN filter expression. If jq is missing,
  // the mock would silently print nothing and every "reuse the open
  // issue" test would fail for the wrong reason - or, worse, a test
  // could pass for the wrong reason. Say so plainly instead.
  const which = execFileSync('bash', ['-c', 'command -v jq || true'], {
    encoding: 'utf8',
  }).trim();
  assert.ok(which, 'jq is not installed - the mock cannot emulate `gh --jq`');
});

test('the sync job can write issues', () => {
  // The token defaults to read-only on this repo
  // (`default_workflow_permissions: read`), so the job must ask for
  // `issues: write` explicitly or the alert can never open an issue.
  //
  // The match is on a YAML MAPPING LINE, not on the words anywhere in
  // the file: a comment that says "`issues: write` lets the failing run
  // open a GitHub issue" would satisfy a loose regex, and the guard
  // would pass while the permission was never granted. A guard that
  // cannot fail is not a guard - and neither is one that passes for
  // the wrong reason.
  const mappingLine = workflow
    .split('\n')
    .find((l) => /^\s+issues:\s*write\s*$/.test(l) && !l.trim().startsWith('#'));
  assert.ok(
    mappingLine,
    'the job does not actually request issues: write - a comment mentioning it is not a permission',
  );
});

test('the alert step runs on failure AND on cancellation', () => {
  // A cancelled job does not run its `failure()` steps. A sync that
  // hits the 60 minute timeout is exactly that case, and it is the one
  // failure that would otherwise stay silent.
  const ifLine = workflow
    .split('\n')
    .find((l) => /^\s*if:.*failure/.test(l) && /cancelled/.test(l));
  assert.ok(
    ifLine,
    'the alert step must run on failure() OR cancelled() - a timed-out job is cancelled and its failure() steps do not run',
  );
});

test('the alert step cannot mask the original error', () => {
  // If the alert step itself fails, the job must not report the alert's
  // error in place of the sync's. Every gh call in the step is
  // followed by an `|| echo "::warning::..."` so the step cannot take
  // the job down with it.
  const ghCalls = shell().split('\n').filter((l) => /^\s*gh /.test(l));
  assert.ok(ghCalls.length >= 2, 'the alert step does not call gh');
  for (const call of ghCalls) {
    const guarded =
      /\|\|\s*(echo|true)/.test(call) ||
      // The `gh issue list` call is allowed to fail: it is wrapped in
      // a command substitution with `|| echo ''`.
      /EXISTING=/.test(call);
    assert.ok(
      guarded,
      `a gh call in the alert step is unguarded and would fail the job: ${call.trim()}`,
    );
  }
});

// ---------------------------------------------------------------------
// The behaviour, proven against a mock gh.
// ---------------------------------------------------------------------

test('the alert opens a new issue when none is open', () => {
  const { log } = runAlert({ MOCK_LIST_OUTPUT: '[]' });
  assert.match(log, /issue create/, 'no issue was created');
  assert.match(log, /Platinumlist sync is failing/, 'the issue has no title');
  assert.match(log, /label platinumlist-sync/, 'the issue has no label');
  assert.match(log, /12345/, 'the issue body does not reference the run');
  assert.doesNotMatch(log, /issue comment/, 'it commented instead of opening an issue');
});

test('the alert updates the existing issue instead of opening another', () => {
  // A sync that stays broken for two days runs twelve times. Twelve
  // identical issues cannot be triaged; one issue with twelve comments
  // can.
  const { log } = runAlert({
    MOCK_LIST_OUTPUT: '[{"number":7,"title":"Platinumlist sync is failing"}]',
  });
  assert.match(log, /issue comment 7/, 'it did not comment on the open alert issue');
  assert.doesNotMatch(log, /issue create/, 'it opened a duplicate issue');
});

test('the alert does not touch an unrelated open issue', () => {
  // The match is on the exact title. If the title ever changes, a
  // stale issue from the old title must not be mistaken for the
  // current one - and, worse, must not be commented on by mistake.
  const { log } = runAlert({
    MOCK_LIST_OUTPUT: '[{"number":9,"title":"Something else entirely"}]',
  });
  assert.match(log, /issue create/, 'it did not open a fresh alert');
  assert.doesNotMatch(log, /issue comment 9/, 'it commented on an unrelated issue');
});
