#!/usr/bin/env node
/**
 * THE EVENT QUALITY GATE'S TEST SUITE.
 *
 * Each rule is proved twice: that it FIRES on a bad row, and that it
 * does NOT fire on the same row once it has been fixed.
 */

import { judgeRow, judgeRows } from '../check-event-quality.mjs';

const TODAY = '2026-12-07';

let pass = 0;
let fail = 0;

function check(label, expected, actual) {
  if (expected === actual) {
    console.log(`  PASS  ${label}`);
    pass++;
  } else {
    console.log(`  FAIL  ${label}  (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`);
    fail++;
  }
}

function rules(row) {
  return judgeRow(row).map((p) => p.rule);
}

const good = {
  id: '00000000-0000-0000-0000-000000000001',
  title: 'A Normal One-Off Concert',
  status: 'published',
  is_hidden: false,
  source_name: 'platinumlist',
  category: 'concerts',
  start_date: '2026-12-20',
  end_date: '2026-12-20',
  date: '2026-12-20',
  time: '20:00',
  start_time: '20:00',
  end_time: '23:00',
  recurrence_pattern: null,
};

console.log('=== 1. RANGE OVER 14 DAYS UNCONFIRMED ===');
check('a clean row breaks nothing', 0, rules(good).length);

const longRange = { ...good, start_date: '2026-11-13', end_date: '2026-12-26', date: '2026-11-13' };
check('a 43-day range with no rule fires', true, rules(longRange).includes('range-over-14-days-unconfirmed'));

const longRangeFixed = {
  ...longRange,
  recurrence_pattern: JSON.stringify({
    frequency: 'weekly', interval: 1, byDay: [5],
    dtstart: '2026-11-13', until: '2026-12-26', time: '20:00',
  }),
};
check('the same row WITH a rule does not fire', false, rules(longRangeFixed).includes('range-over-14-days-unconfirmed'));

const longRangeQuarantined = { ...longRange, status: 'draft', is_hidden: true };
check('the same row quarantined does not fire', false, rules(longRangeQuarantined).includes('range-over-14-days-unconfirmed'));

const shortRange = { ...good, start_date: '2026-12-20', end_date: '2026-12-24' };
check('a 4-day range does not fire', false, rules(shortRange).includes('range-over-14-days-unconfirmed'));

console.log('\n=== 2. CATEGORY UNMAPPED ===');
const guessed = { ...good, category: 'Concerts' };
check('the Concerts default fires', true, rules(guessed).includes('category-unmapped-default'));
const mapped = { ...good, category: 'dining' };
check('a mapped category does not fire', false, rules(mapped).includes('category-unmapped-default'));
const nullCat = { ...good, category: null };
check('a null (UNCATEGORISED) category does not fire', false, rules(nullCat).includes('category-unmapped-default'));

console.log('\n=== 3. TIME FIELD CONTAINING NON-TIME TEXT ===');
const tillLate = { ...good, end_time: 'till late' };
check('"till late" fires', true, rules(tillLate).includes('time-field-not-a-time'));
const fixedTime = { ...good, end_time: '23:59' };
check('a real time does not fire', false, rules(fixedTime).includes('time-field-not-a-time'));
const seconds = { ...good, start_time: '20:00:00' };
check('a time with seconds does not fire', false, rules(seconds).includes('time-field-not-a-time'));
const tba = { ...good, time: 'TBA' };
check('"TBA" fires', true, rules(tba).includes('time-field-not-a-time'));
const empty = { ...good, time: null, start_time: null, end_time: null };
check('null times do not fire', false, rules(empty).includes('time-field-not-a-time'));

console.log('\n=== 4. START DATE IN THE PAST ===');
const past = { ...good, start_date: '2025-05-16', end_date: '2026-12-25', date: '2025-05-16' };
check('a 2025 start fires', true, rules(past).includes('start-date-in-the-past'));
const pastHidden = { ...past, status: 'draft', is_hidden: true };
check('the same row quarantined does not fire', false, rules(pastHidden).includes('start-date-in-the-past'));
const future = { ...good, start_date: '2026-12-20' };
check('a future start does not fire', false, rules(future).includes('start-date-in-the-past'));

/*
 * A CONFIRMED RECURRENCE whose FIRST occurrence was last month is still
 * running. It still happens today. It must not be flagged as stale.
 */
const runningRecurrence = {
  ...good,
  start_date: '2026-11-13',
  end_date: '2026-12-26',
  date: '2026-11-13',
  recurrence_pattern: JSON.stringify({
    frequency: 'weekly', interval: 1, byDay: [5],
    dtstart: '2026-11-13', until: '2026-12-26', time: '20:00',
  }),
};
check('a running recurrence is not stale', false, rules(runningRecurrence).includes('start-date-in-the-past'));
check('a running recurrence is not an unconfirmed long range', false, rules(runningRecurrence).includes('range-over-14-days-unconfirmed'));

console.log('\n=== 5. A REAL DEFECTIVE ROW BREAKS SEVERAL RULES ===');
const allBad = {
  ...good,
  start_date: '2025-05-16',
  end_date: '2026-12-25',
  date: '2025-05-16',
  category: 'Concerts',
  end_time: 'till late',
};
const allRules = rules(allBad).sort();
check('all four fire', 'category-unmapped-default,range-over-14-days-unconfirmed,start-date-in-the-past,time-field-not-a-time', allRules.join(','));

console.log('\n=== 6. THE AGGREGATE ===');
const violations = judgeRows([good, allBad, longRangeFixed]);
check('one violation from three rows', 1, violations.length);

console.log('\n==========================================');
console.log(` PASSED: ${pass}   FAILED: ${fail}`);
console.log('==========================================');
process.exit(fail === 0 ? 0 : 1);
