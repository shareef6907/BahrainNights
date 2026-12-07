#!/usr/bin/env node
/**
 * THE MONTH WINDOW TEST.
 *
 * WHY THIS TEST EXISTS
 * --------------------
 * There are TWO implementations of the time filters, and they do not
 * agree.
 *
 *   THE SERVER, src/lib/events/recency-filter.ts:
 *       'month' -> the NEXT 30 DAYS
 *       recencyWindowDates('month', now) gives today .. today+30
 *
 *   THE CLIENT, src/components/events/EventsPageClient.tsx:
 *       'month' -> THE CURRENT CALENDAR MONTH
 *       firstDayISO = `${year}-${month}-01`
 *       lastDayISO  = the last day of that month
 *
 * Measured on 8 December 2026:
 *
 *       the CLIENT "month" window: 2026-12-01 -> 2026-12-31
 *       the SERVER "month" window: 2026-12-08 -> 2027-01-06
 *
 * The client keeps 21 rows and the server keeps 33 - twelve rows
 * differ. The 12 are the November events the server's base query
 * returns but the client's calendar month drops.
 *
 * On the last day of a month the two windows are wildly different: the
 * server looks a month AHEAD, the client looks at a month that is
 * nearly over. So the same chip means different things depending on
 * which side of the boundary it is clicked, and the count in the header
 * disagrees with the grid.
 *
 * THE FIX
 * -------
 * The client uses the SHARED resolver - `recencyWindowDates` from
 * src/lib/events/recency-filter.ts - for every chip. One rule, one
 * place, both sides.
 *
 * RUN IT
 *
 *     npx tsx --test tests/unit/events-time-filters.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  recencyWindowDates,
  matchesDate,
} from '../../src/lib/events/recency-filter';

/** The reference "now" the windows are computed from. */
const NOW = new Date('2026-12-08T09:00:00Z');

test("the month window is the next 30 days, not the calendar month", () => {
  const dates = recencyWindowDates('month', NOW);
  assert.equal(dates.length, 30);
  assert.equal(dates[0], '2026-12-08');
  assert.equal(dates[dates.length - 1], '2027-01-06');

  // The calendar month would be 2026-12-01 .. 2026-12-31. It must NOT
  // be the answer, and the window must include January.
  assert.ok(
    dates.includes('2027-01-05'),
    'the month window must include the days in January'
  );
  assert.ok(
    !dates.includes('2026-12-01'),
    'the month window must not start at the start of the calendar month'
  );
});

test('the month window on the last day of a month still looks a month ahead', () => {
  // 31 December. The calendar month would be 31 Dec .. 31 Dec - one day.
  // The rule must be the next 30 days.
  const newYearsEve = new Date('2026-12-31T09:00:00Z');
  const dates = recencyWindowDates('month', newYearsEve);
  assert.equal(dates.length, 30);
  assert.equal(dates[0], '2026-12-31');
  assert.equal(dates[dates.length - 1], '2027-01-29');
  assert.ok(dates.includes('2027-01-15'), 'January must be included');
});

test('the month window is the same on both sides of the boundary', () => {
  // The same day, computed from the first of the month and from the
  // last. Both must give a 30-day window starting today.
  const first = recencyWindowDates('month', new Date('2026-12-01T09:00:00Z'));
  const last = recencyWindowDates('month', new Date('2026-12-31T09:00:00Z'));
  assert.equal(first.length, 30);
  assert.equal(last.length, 30);
  assert.equal(first[0], '2026-12-01');
  assert.equal(last[0], '2026-12-31');
});

test('the today window is exactly one day, in Bahrain', () => {
  const dates = recencyWindowDates('today', NOW);
  assert.equal(dates.length, 1);
  assert.equal(dates[0], '2026-12-08');
});

test('the weekend window is the BAHRAIN weekend - Thursday to Saturday', () => {
  // 8 December 2026 is a Monday. The next Bahrain weekend is Thu 10 to
  // Sat 12.
  const dates = recencyWindowDates('weekend', NOW);
  assert.deepEqual(dates, ['2026-12-10', '2026-12-12']);

  // On a Saturday the weekend is the one that is already running.
  const saturday = recencyWindowDates('weekend', new Date('2026-12-12T09:00:00Z'));
  assert.deepEqual(saturday, ['2026-12-10', '2026-12-12']);

  // On a Thursday it starts today.
  const thursday = recencyWindowDates('weekend', new Date('2026-12-10T09:00:00Z'));
  assert.deepEqual(thursday, ['2026-12-10', '2026-12-12']);
});

test('the week window is seven days from today', () => {
  const dates = recencyWindowDates('week', NOW);
  assert.equal(dates.length, 7);
  assert.equal(dates[0], '2026-12-08');
  assert.equal(dates[dates.length - 1], '2026-12-14');
});

test('an event inside the next 30 days is inside the month window', () => {
  const newYearsEve = {
    start_date: '2026-12-31',
    end_date: '2026-12-31',
    date: '2026-12-31',
    recurrence_pattern: null,
    recurrence_days: null,
  };
  const earlyJanuary = {
    start_date: '2027-01-05',
    end_date: '2027-01-05',
    date: '2027-01-05',
    recurrence_pattern: null,
    recurrence_days: null,
  };
  const dates = recencyWindowDates('month', NOW);

  const inWindow = (row: typeof newYearsEve) =>
    dates.some((d) => matchesDate(row, d, dates[0], dates[dates.length - 1]));

  assert.equal(inWindow(newYearsEve), true);
  assert.equal(
    inWindow(earlyJanuary),
    true,
    'an event in the first days of January must show under This Month in December'
  );
});

test('an event from last November is NOT in the month window from December', () => {
  // This is one of the twelve rows the two rules disagreed about.
  const november = {
    start_date: '2026-11-13',
    end_date: '2026-11-13',
    date: '2026-11-13',
    recurrence_pattern: null,
    recurrence_days: null,
  };
  const dates = recencyWindowDates('month', NOW);
  const inWindow = dates.some((d) =>
    matchesDate(november, d, dates[0], dates[dates.length - 1])
  );
  assert.equal(inWindow, false);
});
