#!/usr/bin/env node
/**
 * THE RECURRENCE MODEL'S TEST SUITE.
 *
 * The rule that matters: a recurrence is derived ONLY when the source
 * states a pattern AND the pattern actually fits the row. An invented
 * recurrence is the same failure as an invented event.
 */

import {
  assessRecurrence,
  deriveRecurrenceRule,
  occurrencesBetween,
  daysBetween,
  isoDayOfWeek,
} from '../../src/lib/events/recurrence.ts';

let pass = 0;
let fail = 0;

function check(label, expected, actual) {
  const e = JSON.stringify(expected);
  const a = JSON.stringify(actual);
  if (e === a) {
    console.log(`  PASS  ${label}`);
    pass++;
  } else {
    console.log(`  FAIL  ${label}  (got ${a}, expected ${e})`);
    fail++;
  }
}

console.log('=== THE DAY OF WEEK ===');
check('a Friday is ISO 5', 5, isoDayOfWeek('2026-11-13'));
check('a Sunday is ISO 7', 7, isoDayOfWeek('2026-11-15'));
check('a Monday is ISO 1', 1, isoDayOfWeek('2026-11-16'));
check('the span is in days', 43, daysBetween('2026-11-13', '2026-12-26'));

console.log('\n=== A WEEKLY RULE IS DERIVED FROM THE SOURCE ===');
const weekly = deriveRecurrenceRule(
  'Join us every Friday for Cielo Oriental Night.',
  '2026-11-13',
  '2026-12-26',
  '20:00'
);
check('the frequency is weekly', 'weekly', weekly?.frequency);
check('it runs on Friday', [5], weekly?.byDay);
check('the first occurrence is the start', '2026-11-13', weekly?.dtstart);
check('the rule runs until the end', '2026-12-26', weekly?.until);

console.log('\n=== A RULE IS NEVER GUESSED ===');
check('no source text, no rule', null, deriveRecurrenceRule(null, '2026-11-13', '2026-12-26', '20:00'));
check('source with no pattern, no rule', null, deriveRecurrenceRule('A dinner show.', '2026-11-13', '2026-12-26', '20:00'));

console.log('\n=== "DAILY" IS ONLY A RULE WHEN IT REALLY IS ONE ===');
check('"The Daily Show" is not a daily rule', null,
  deriveRecurrenceRule('One of the most acclaimed entertainers. The Daily Show.', '2026-11-28', '2027-03-28', '20:00'));
check('"operational on a daily basis" is not a daily rule', null,
  deriveRecurrenceRule('The tour is operational on a daily basis.', '2023-09-27', '2027-01-10', '09:00'));
check('"every day" IS a daily rule', 'daily',
  deriveRecurrenceRule('Open every day from 10am.', '2026-12-01', '2027-01-31', '10:00')?.frequency);
check('"daily brunch" IS a daily rule', 'daily',
  deriveRecurrenceRule('Daily brunch served 8am to 2pm.', '2026-12-01', '2027-01-31', '08:00')?.frequency);

console.log('\n=== A SINGLE EVENT IS NOT A RECURRENCE ===');
const single = deriveRecurrenceRule(
  'Every Saturday the show performs.',
  '2026-12-05',
  '2026-12-05',
  '20:00'
);
check('a one-day range with "every Saturday" has no rule', null, single);

console.log('\n=== THE FIRST OCCURRANCE MUST BE ON THE DAY THE SOURCE NAMES ===');
const mismatched = deriveRecurrenceRule(
  'Training sessions run every Thursday.',
  '2026-04-17',
  '2026-12-31',
  '09:00'
);
check('a start on Friday with "every Thursday" has no rule', null, mismatched);

console.log('\n=== THE STATED START WINS ===');
/*
 * "Every Friday From Jun 28th". The source states a month and a day but
 * no year. 28 June 2024 IS a Friday and 28 June 2026 is a Sunday, so the
 * only candidate that fits the named day is 2024 - and that is the first
 * occurrence of a rule that runs to December 2026.
 */
const stated = deriveRecurrenceRule(
  'Date: Every Friday From Jun 28th. Schedule: 8:30PM.',
  '2024-04-23',
  '2026-12-25',
  '20:30'
);
check('the stated start is used', '2024-06-28', stated?.dtstart);
check('the day still fits', [5], stated?.byDay);

/*
 * A stated start that does NOT fall on the named day is not a rule at
 * all - the phrase is somewhere in the copy, not a rule for this event.
 */
const noFit = deriveRecurrenceRule(
  'Training sessions run every Thursday from 17 April.',
  '2026-04-17',
  '2026-12-31',
  '09:00'
);
check('a stated start on the wrong day gives no rule', null, noFit);

console.log('\n=== THE OCCURRENCES ARE COMPUTED ===');
const rule = {
  frequency: 'weekly',
  interval: 1,
  byDay: [5],
  dtstart: '2026-11-13',
  until: '2026-12-26',
  time: '20:00',
};
const fridays = occurrencesBetween(rule, '2026-11-01', '2026-12-31');
check('there are 7 Fridays in the window', 7, fridays.length);
check('the first is 13 November', '2026-11-13', fridays[0]);
check('the last is 25 December', '2026-12-25', fridays[fridays.length - 1]);
check('every one is a Friday', true, fridays.every((d) => isoDayOfWeek(d) === 5));

console.log('\n=== A LONG RANGE WITH NO RULE IS QUARANTINED ===');
const quarantine = assessRecurrence({
  startDate: '2026-11-13',
  endDate: '2026-12-26',
  sourceText: 'Cielo Oriental Night. Rooftop views.',
  time: '20:00',
});
check('the state is long_range', 'long_range', quarantine.state);
check('there is no rule', null, quarantine.rule);
check('the reason says why', true, !!quarantine.reason);

console.log('\n=== A HUMAN CONFIRMATION ALLOWS A LONG RANGE ===');
const confirmed = assessRecurrence({
  startDate: '2026-10-21',
  endDate: '2027-04-21',
  sourceText: 'The Isa Al Kabeer Exhibition.',
  time: '10:00',
  humanConfirmed: true,
});
check('the state is confirmed', 'confirmed', confirmed.state);

console.log('\n=== A SHORT RANGE IS A NORMAL EVENT ===');
const short = assessRecurrence({
  startDate: '2026-12-20',
  endDate: '2026-12-24',
  sourceText: 'A four day festival.',
  time: '18:00',
});
check('the state is single', 'single', short.state);

console.log('\n=== A WEEKLY NIGHT WITH A RULE IS CONFIRMED ===');
const weeklyAssessment = assessRecurrence({
  startDate: '2026-11-13',
  endDate: '2026-12-26',
  sourceText: 'Join us every Friday for Cielo Oriental Night.',
  time: '20:00',
});
check('the state is confirmed', 'confirmed', weeklyAssessment.state);
check('the rule exists', true, !!weeklyAssessment.rule);

console.log('\n==========================================');
console.log(` PASSED: ${pass}   FAILED: ${fail}`);
console.log('==========================================');
process.exit(fail === 0 ? 0 : 1);
