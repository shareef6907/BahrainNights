/**
 * THE BAHRAIN WINDOWS, TESTED.
 *
 * Brief Sec 16, Day 3: "Build all 18 gates and the Gate Report. Deliberately
 * feed each gate a failing input and prove it fails. A gate that has never
 * failed in testing is not a gate."
 *
 * This is the same discipline applied to the calendar rules that decide which
 * dates a recency page publishes. Every case below is a date a reader can
 * actually arrive on, and each one has one right answer.
 *
 * Run: npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  bahrainToday,
  addBahrainDays,
  weekendWindow,
  workweekWindow,
} from '../../src/lib/seo/bahrain-window';

test('bahrainToday rolls at 00:00 Bahrain, not UTC', () => {
  // 2026-12-12 21:30 UTC is already 2026-12-13 00:30 in Bahrain (UTC+3).
  const lateUtc = new Date('2026-12-12T21:30:00Z');
  assert.equal(bahrainToday(lateUtc), '2026-12-13');

  // 2026-12-12 20:59 UTC is 2026-12-12 23:59 in Bahrain - still the 12th.
  const justBefore = new Date('2026-12-12T20:59:00Z');
  assert.equal(bahrainToday(justBefore), '2026-12-12');
});

test('addBahrainDays crosses a month boundary', () => {
  assert.equal(addBahrainDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addBahrainDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addBahrainDays('2026-12-13', 5), '2026-12-18');
});

test('weekendWindow: Friday and Saturday belong to the weekend in progress', () => {
  const friday = weekendWindow('2026-12-11');
  assert.equal(friday.friday, '2026-12-11');
  assert.equal(friday.saturday, '2026-12-12');
  assert.equal(friday.inProgress, true);

  const saturday = weekendWindow('2026-12-12');
  assert.equal(saturday.friday, '2026-12-11');
  assert.equal(saturday.saturday, '2026-12-12');
  assert.equal(saturday.inProgress, true);
});

test('weekendWindow: Sunday to Thursday look forward to the coming weekend', () => {
  // Sunday. The weekend that just happened is over; the coming one is Fri 18.
  // An off-by-one here returns Thursday 17 - Friday 18, which is not a
  // weekend at all.
  const sunday = weekendWindow('2026-12-13');
  assert.equal(sunday.friday, '2026-12-18');
  assert.equal(sunday.saturday, '2026-12-19');
  assert.equal(sunday.inProgress, false);

  assert.equal(weekendWindow('2026-12-14').friday, '2026-12-18'); // Monday
  assert.equal(weekendWindow('2026-12-15').friday, '2026-12-18'); // Tuesday
  assert.equal(weekendWindow('2026-12-16').friday, '2026-12-18'); // Wednesday
  assert.equal(weekendWindow('2026-12-17').friday, '2026-12-18'); // Thursday
});

test('weekendWindow: every day of a full week yields a Friday-Saturday pair', () => {
  for (let d = 11; d <= 19; d++) {
    const date = `2026-12-${String(d).padStart(2, '0')}`;
    const w = weekendWindow(date);
    const fridayWeekday = new Date(w.friday + 'T00:00:00Z').getUTCDay();
    const saturdayWeekday = new Date(w.saturday + 'T00:00:00Z').getUTCDay();
    assert.equal(fridayWeekday, 5, `${date}: friday is ${w.friday}`);
    assert.equal(saturdayWeekday, 6, `${date}: saturday is ${w.saturday}`);
    assert.equal(w.endExclusive, addBahrainDays(w.saturday, 1));
  }
});

test('workweekWindow: Sunday to Thursday show the working week in progress', () => {
  const sunday = workweekWindow('2026-12-13');
  assert.equal(sunday.start, '2026-12-13');
  assert.equal(sunday.end, '2026-12-17');

  assert.equal(workweekWindow('2026-12-16').start, '2026-12-13'); // Wednesday
  assert.equal(workweekWindow('2026-12-17').start, '2026-12-13'); // Thursday
});

test('workweekWindow: Friday and Saturday look ahead to the coming working week', () => {
  // The working week that "contains" Friday ended on Thursday, so showing
  // it would publish a page of past events.
  const friday = workweekWindow('2026-12-11');
  assert.equal(friday.start, '2026-12-13');
  assert.equal(friday.end, '2026-12-17');

  const saturday = workweekWindow('2026-12-12');
  assert.equal(saturday.start, '2026-12-13');
  assert.equal(saturday.end, '2026-12-17');
});

test('workweekWindow: always exactly Sunday to Thursday, and never in the past', () => {
  for (let d = 6; d <= 26; d++) {
    const date = `2026-12-${String(d).padStart(2, '0')}`;
    const w = workweekWindow(date);
    const startWeekday = new Date(w.start + 'T00:00:00Z').getUTCDay();
    const endWeekday = new Date(w.end + 'T00:00:00Z').getUTCDay();
    assert.equal(startWeekday, 0, `${date}: start ${w.start} is not a Sunday`);
    assert.equal(endWeekday, 4, `${date}: end ${w.end} is not a Thursday`);
    assert.equal(w.end, addBahrainDays(w.start, 4));
    assert.ok(
      w.end >= date,
      `${date}: the working week ends ${w.end}, before the date itself`
    );
  }
});
