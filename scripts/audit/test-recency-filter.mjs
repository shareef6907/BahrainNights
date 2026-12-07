#!/usr/bin/env node
/**
 * THE RECENCY FILTER'S TEST SUITE.
 *
 * The rule that matters: a weekly venue night appears on the days it
 * actually happens, and a long range with no confirmed rule does not
 * appear on a recency page at all.
 */

import { matchesDate, recencyWindowDates, parseStoredRule } from '../../src/lib/events/recency-filter.ts';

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

/** A weekly Friday night, 13 Nov - 26 Dec 2026. */
const weeklyFriday = {
  start_date: '2026-11-13',
  end_date: '2026-12-26',
  date: '2026-11-13',
  recurrence_pattern: JSON.stringify({
    frequency: 'weekly', interval: 1, byDay: [5],
    dtstart: '2026-11-13', until: '2026-12-26', time: '20:00',
  }),
  recurrence_days: '5',
};

/** A long range with no rule — the defect. */
const longRangeNoRule = {
  start_date: '2026-11-13',
  end_date: '2026-12-26',
  date: '2026-11-13',
  recurrence_pattern: null,
  recurrence_days: null,
};

/** A single one-off event. */
const single = {
  start_date: '2026-12-20',
  end_date: '2026-12-20',
  date: '2026-12-20',
  recurrence_pattern: null,
  recurrence_days: null,
};

/** A human-confirmed long range. */
const humanConfirmed = {
  start_date: '2026-10-21',
  end_date: '2027-04-21',
  date: '2026-10-21',
  recurrence_pattern: JSON.stringify({
    frequency: 'daily', interval: 1, byDay: [],
    dtstart: '2026-10-21', until: '2027-04-21', time: '10:00',
    confirmedBy: 'human',
  }),
  recurrence_days: null,
};

console.log('=== A SINGLE EVENT MATCHES ONLY ITS OWN DAY ===');
check('it matches its day', true, matchesDate(single, '2026-12-20'));
check('it does not match another day', false, matchesDate(single, '2026-12-21'));

console.log('\n=== A WEEKLY NIGHT MATCHES ONLY ITS DAY ===');
check('Friday 13 November', true, matchesDate(weeklyFriday, '2026-11-13'));
check('Friday 20 November', true, matchesDate(weeklyFriday, '2026-11-20'));
check('Friday 11 December', true, matchesDate(weeklyFriday, '2026-12-11'));
check('Thursday 12 November - NOT a Friday', false, matchesDate(weeklyFriday, '2026-11-12'));
check('Saturday 14 November - NOT a Friday', false, matchesDate(weeklyFriday, '2026-11-14'));
check('Monday 7 December - NOT a Friday', false, matchesDate(weeklyFriday, '2026-12-07'));
check('after the rule ends - 2 January', false, matchesDate(weeklyFriday, '2027-01-02'));

console.log('\n=== A LONG RANGE WITH NO RULE NEVER MATCHES ===');
check('on its start date', false, matchesDate(longRangeNoRule, '2026-11-13'));
check('on a Friday inside it', false, matchesDate(longRangeNoRule, '2026-11-20'));
check('on today', false, matchesDate(longRangeNoRule, '2026-12-07'));
check('on its end date', false, matchesDate(longRangeNoRule, '2026-12-26'));

console.log('\n=== A HUMAN-CONFIRMED LONG RANGE MAY MATCH ===');
check('it matches a day inside it', true, matchesDate(humanConfirmed, '2026-12-07'));
check('it matches its start', true, matchesDate(humanConfirmed, '2026-10-21'));
check('it does not match before it', false, matchesDate(humanConfirmed, '2026-10-20'));

console.log('\n=== A NORMAL MULTI-DAY EVENT MATCHES EVERY DAY OF ITS RANGE ===');
const multiDay = {
  start_date: '2026-12-20',
  end_date: '2026-12-24',
  date: '2026-12-20',
  recurrence_pattern: null,
  recurrence_days: null,
};
check('the first day', true, matchesDate(multiDay, '2026-12-20'));
check('the middle', true, matchesDate(multiDay, '2026-12-22'));
check('the last day', true, matchesDate(multiDay, '2026-12-24'));
check('the day after', false, matchesDate(multiDay, '2026-12-25'));

console.log('\n=== THE RECENCY WINDOWS ===');
const now = new Date('2026-12-07T09:00:00Z'); // a Monday
check('today is one day', ['2026-12-07'], recencyWindowDates('today', now));
check('the weekend is Sat and Sun', ['2026-12-12', '2026-12-13'], recencyWindowDates('weekend', now));
check('the week is seven days', 7, recencyWindowDates('week', now).length);
check('the month is thirty days', 30, recencyWindowDates('month', now).length);
check('all is empty', [], recencyWindowDates('all', now));

console.log('\n=== THE STORED RULE PARSES ===');
check('a valid rule parses', 'weekly', parseStoredRule(weeklyFriday.recurrence_pattern)?.frequency);
check('null parses to null', null, parseStoredRule(null));
check('rubbish parses to null', null, parseStoredRule('not json'));

console.log('\n==========================================');
console.log(` PASSED: ${pass}   FAILED: ${fail}`);
console.log('==========================================');
process.exit(fail === 0 ? 0 : 1);
