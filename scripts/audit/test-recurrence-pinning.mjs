#!/usr/bin/env node
/**
 * THE PINNING TEST.
 *
 * src/lib/events/recency-filter.ts deliberately duplicates three helpers
 * from src/lib/events/recurrence.ts, so that the recency filter can be
 * loaded by plain Node as well as by Next. That duplication is only safe
 * if the two copies cannot drift apart.
 *
 * THIS TEST IS WHAT STOPS THEM DRIFTING.
 */

import {
  occurrencesBetween as fromRecurrence,
  daysBetween as daysFromRecurrence,
  isoDayOfWeek as dowFromRecurrence,
} from '../../src/lib/events/recurrence.ts';
import {
  occurrencesBetween as fromRecency,
  daysBetween as daysFromRecency,
  isoDayOfWeek as dowFromRecency,
} from '../../src/lib/events/recency-filter.ts';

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

console.log('=== THE DAY OF THE WEEK MATCHES ===');
for (const d of ['2026-11-13', '2026-11-15', '2026-11-16', '2026-12-25', '2025-05-30']) {
  check(`${d}`, dowFromRecurrence(d), dowFromRecency(d));
}

console.log('\n=== THE DAY COUNT MATCHES ===');
for (const [s, e] of [
  ['2026-01-01', '2026-12-31'],
  ['2026-11-13', '2026-12-26'],
  ['2025-01-01', '2025-02-01'],
  ['2026-12-07', '2026-12-07'],
  ['2025-05-16', '2026-12-25'],
]) {
  check(`${s} -> ${e}`, daysFromRecurrence(s, e), daysFromRecency(s, e));
}

console.log('\n=== THE OCCURRENCES MATCH ===');
const RULES = [
  { frequency: 'weekly', interval: 1, byDay: [5], dtstart: '2026-11-13', until: '2026-12-26' },
  { frequency: 'weekly', interval: 1, byDay: [6, 7], dtstart: '2026-08-01', until: '2027-02-28' },
  { frequency: 'weekly', interval: 1, byDay: [], dtstart: '2026-11-13', until: '2026-12-26' },
  { frequency: 'daily', interval: 1, byDay: [], dtstart: '2026-12-01', until: '2026-12-10' },
  { frequency: 'monthly', interval: 1, byDay: [], dtstart: '2026-12-05', until: '2027-04-05' },
];
for (const rule of RULES) {
  const label = `${rule.frequency} ${rule.byDay.join('/') || ''}`;
  for (const [from, to] of [
    ['2026-11-01', '2026-12-31'],
    ['2026-01-01', '2027-12-31'],
    ['2026-12-07', '2026-12-07'],
  ]) {
    check(
      `${label} ${from}->${to}`,
      fromRecurrence(rule, from, to),
      fromRecency(rule, from, to)
    );
  }
}

console.log('\n==========================================');
console.log(` PASSED: ${pass}   FAILED: ${fail}`);
console.log('==========================================');
process.exit(fail === 0 ? 0 : 1);
