/**
 * THE EXPIRED-EVENT RULE.
 *
 * Brief Sec 10.1.3, decided 6 Dec 2026: an event whose end date has
 * passed must be `noindex, follow` on its detail page, removed from the
 * sitemap, and kept alive at HTTP 200.
 *
 * Measured live 2026-12-12: the detail pages of the three expired
 * festivals still published `<meta name="robots" content="index, follow"/>`.
 *
 * These tests pin the boundary conditions, because the boundary is where
 * this rule goes wrong in both directions:
 *   - an event that ends TODAY is still running and must stay indexable;
 *   - an event that ended YESTERDAY must be noindexed;
 *   - "today" is Bahrain's today, not UTC's - an event that ends at
 *     23:00 Bahrain is over on the same calendar date;
 *   - a row with no usable date is NOT expired. An unknown end is not
 *     evidence of a passed end, and noindexing a live event is its own
 *     harm.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  bahrainToday,
  eventEndDate,
  hasEventPassed,
} from '../../src/lib/events/has-event-passed';

/** 2026-12-12T09:00:00Z = 2026-12-12 12:00 Bahrain. */
const NOON_BAHRAIN = new Date('2026-12-12T09:00:00Z');

test('an event that ended yesterday has passed', () => {
  assert.equal(
    hasEventPassed({ end_date: '2026-12-11' }, NOON_BAHRAIN),
    true,
    'an event that ended yesterday must be noindexed'
  );
});

test('an event that ends today has NOT passed', () => {
  assert.equal(
    hasEventPassed({ end_date: '2026-12-12' }, NOON_BAHRAIN),
    false,
    'an event that ends today is still running and must stay indexable'
  );
});

test('an event that ends tomorrow has not passed', () => {
  assert.equal(
    hasEventPassed({ end_date: '2026-12-13' }, NOON_BAHRAIN),
    false
  );
});

test('a single-day event uses its own date as its end', () => {
  assert.equal(
    hasEventPassed({ date: '2026-12-11' }, NOON_BAHRAIN),
    true,
    'a single-day event that was yesterday is over'
  );
  assert.equal(
    hasEventPassed({ date: '2026-12-12' }, NOON_BAHRAIN),
    false,
    'a single-day event that is today is not over'
  );
});

test('end_date wins over start_date for a multi-day event', () => {
  assert.equal(
    hasEventPassed(
      { start_date: '2026-12-10', end_date: '2026-12-20' },
      NOON_BAHRAIN
    ),
    false,
    'a festival still running on its tenth day is not over'
  );
  assert.equal(
    hasEventPassed(
      { start_date: '2026-10-21', end_date: '2026-12-11' },
      NOON_BAHRAIN
    ),
    true
  );
});

test('an event with no usable date is NOT treated as expired', () => {
  assert.equal(hasEventPassed({}, NOON_BAHRAIN), false);
  assert.equal(hasEventPassed({ date: null, end_date: null }, NOON_BAHRAIN), false);
  assert.equal(hasEventPassed({ date: 'not-a-date' }, NOON_BAHRAIN), false);
});

test('today is Bahrain\'s today, not UTC\'s', () => {
  // 2026-12-11T22:00:00Z is 2026-12-12 01:00 in Bahrain. A UTC date
  // would say the 11th and keep yesterday's event indexable for three
  // more hours.
  assert.equal(bahrainToday(new Date('2026-12-11T22:00:00Z')), '2026-12-12');
  // 2026-12-12T21:00:00Z is 2026-12-13 00:00 in Bahrain - the date has
  // already rolled over locally.
  assert.equal(bahrainToday(new Date('2026-12-12T21:00:00Z')), '2026-12-13');
  // Midday UTC is the same calendar date in Bahrain.
  assert.equal(bahrainToday(new Date('2026-12-12T09:00:00Z')), '2026-12-12');
});

test('an event stays indexable for its whole final day', () => {
  // The rule is DATE-based: an event whose end date is today has not
  // passed yet, whatever the clock says. That is deliberate.
  //
  // The safe direction matters: noindexing an event that is still running
  // is a worse error than noindexing one a few hours late. A wrong
  // `noindex` takes a live event out of the index while it can still sell
  // tickets; a late one merely leaves a dead page indexed a little
  // longer, and the next run catches it.
  //
  // 2026-12-11T20:00:01Z is 2026-12-11 23:00:01 in Bahrain - the event's
  // final day is still the 11th, so it is still indexable.
  const finalEvening = new Date('2026-12-11T20:00:01Z');
  assert.equal(bahrainToday(finalEvening), '2026-12-11');
  assert.equal(
    hasEventPassed({ end_date: '2026-12-11' }, finalEvening),
    false,
    'an event on its final day stays indexable'
  );

  // 2026-12-11T21:00:00Z is 2026-12-12 00:00 in Bahrain. The calendar
  // date has rolled over, so the event is now over.
  const bahrainMidnight = new Date('2026-12-11T21:00:00Z');
  assert.equal(bahrainToday(bahrainMidnight), '2026-12-12');
  assert.equal(
    hasEventPassed({ end_date: '2026-12-11' }, bahrainMidnight),
    true,
    'the event is over once Bahrain has passed midnight'
  );
});

test('eventEndDate reads the columns in the right order', () => {
  assert.equal(
    eventEndDate({ end_date: '2026-12-31', start_date: '2026-12-01', date: '2026-12-01' }),
    '2026-12-31'
  );
  assert.equal(
    eventEndDate({ end_date: null, start_date: '2026-12-01', date: '2026-12-01' }),
    '2026-12-01'
  );
  assert.equal(eventEndDate({ end_date: null, start_date: null, date: '2026-12-01' }), '2026-12-01');
  assert.equal(eventEndDate({}), null);
});
