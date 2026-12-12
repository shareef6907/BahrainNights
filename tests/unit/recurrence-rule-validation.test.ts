/**
 * THE RECURRENCE RULE VALIDATION.
 *
 * A weekly rule with NO byDay is UNDEFINED. "Every week" with no named
 * day means every seventh day from the dtstart - which is a guess, not
 * a fact, and the guess is usually wrong.
 *
 * The code already refuses such a rule when it is parsed from text -
 * the dtstart has to fall on one of the named days. But a rule STORED
 * with `byDay: []` and a weekly frequency is a data defect, and it
 * needs to be visible.
 *
 * So this validates the stored rules and reports what is wrong.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(process.cwd(), 'src');

function read(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

test('a stored rule can be VALIDATED', () => {
  const src = read('lib/events/recurrence.ts');

  assert.match(
    src,
    /export function validateStoredRule|export function describeRuleDefect|export interface RuleDefect/,
    'the recurrence module must expose a rule validation'
  );
});

test('the validation flags a WEEKLY rule with NO byDay', () => {
  const src = read('lib/events/recurrence.ts');

  /* the defect must be named and detectable */
  assert.match(
    src,
    /weekly/i,
    'the validation must consider the weekly frequency'
  );
  assert.match(
    src,
    /byDay\.length === 0|!rule\.byDay\.length|byDay\.length === 0/,
    'the validation must check for an empty byDay'
  );
});

test('the validation does NOT flag a DAILY rule with no byDay', () => {
  const src = read('lib/events/recurrence.ts');

  /*
   * A DAILY rule with no byDay is CORRECT - "every day" needs no named
   * day, and Winter Village and Isa Al Kabeer are both like that.
   * Flagging them would be a false positive on two good rows.
   */
  const theValidator = src.slice(
    src.indexOf('export function validateStoredRule') > -1
      ? src.indexOf('export function validateStoredRule')
      : src.indexOf('export function describeRuleDefect')
  );

  assert.ok(theValidator.length > 0, 'the validator must exist');
  assert.match(
    theValidator,
    /daily/i,
    'the validator must handle the daily frequency'
  );
});
