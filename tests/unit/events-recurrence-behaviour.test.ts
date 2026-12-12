/**
 * THE SHARED PREDICATE, BEHAVIOURALLY.
 *
 * The rows are the real ones, with the real recurrence rules, and the
 * convention is 0 = Sunday. Saturday 2026-12-12 is the day the bug was
 * reported on.
 *
 * The expectation:
 *
 *   ON SATURDAY, "TODAY" SHOWS:
 *     Nasser Bin Hamad: Al-Hidd SC v Malkiya   (a plain event on the day)
 *     Nasser Bin Hamad: Sitra SC v Manama SC   (a plain event on the day)
 *     Winter Village Returns to The Avenues    (daily)
 *     Farmers' Market                           (Saturdays)
 *     Isa Al Kabeer Exhibition                 (daily)
 *
 *   AND THESE FIVE MUST DISAPPEAR:
 *     Friday Brunch at Wembley   byDay [5] Friday
 *     Tiki Brunch                byDay [5] Friday
 *     Friday - Cielo Oriental    byDay [5] Friday
 *     Live Jazz at Belle         byDay [3] Wednesday
 *     The Drunch Society         byDay [4] Thursday
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const THE_MODULE = path.join(
  process.cwd(),
  'src/lib/events/live-events.ts'
);

async function load() {
  return import(pathToFileURL(THE_MODULE).href);
}

/** Saturday 2026-12-12. The convention is 0 = Sunday. */
const SATURDAY = '2026-12-12';

function theRow(
  theTitle: string,
  theStart: string,
  theEnd: string,
  theByDay: number[] | null,
  theFrequency: 'weekly' | 'daily' = 'weekly'
) {
  return {
    title: theTitle,
    date: theStart,
    start_date: theStart,
    end_date: theEnd,
    is_recurring: true,
    recurrence_pattern: JSON.stringify({
      frequency: theFrequency,
      interval: 1,
      byDay: theByDay || [],
      dtstart: theStart,
      until: theEnd,
      time: '19:00:00',
    }),
  };
}

test('a FRIDAY weekly event does NOT happen on Saturday', async () => {
  const { occursOnDate } = await load();

  const theRows = [
    theRow('Friday Brunch at Wembley', '2026-12-04', '2026-12-18', [5]),
    theRow('Tiki Brunch', '2025-05-16', '2026-12-25', [5]),
    theRow('Friday - Cielo Oriental', '2026-11-13', '2026-12-26', [5]),
    theRow('Live Jazz at Belle', '2026-11-11', '2026-12-31', [3]),
    theRow('The Drunch Society', '2026-06-04', '2026-12-31', [4]),
  ];

  for (const theEvent of theRows) {
    assert.equal(
      occursOnDate(theEvent as never, SATURDAY),
      false,
      `${theEvent.title} must NOT be on Saturday`
    );
  }
});

test('a SATURDAY or DAILY event DOES happen on Saturday', async () => {
  const { occursOnDate } = await load();

  const theRows = [
    theRow('Farmers Market', '2026-12-05', '2027-02-13', [6]),
    theRow('Winter Village', '2026-11-05', '2026-12-31', null, 'daily'),
    theRow('Isa Al Kabeer Exhibition', '2026-10-21', '2027-04-21', null, 'daily'),
  ];

  for (const theEvent of theRows) {
    assert.equal(
      occursOnDate(theEvent as never, SATURDAY),
      true,
      `${theEvent.title} MUST be on Saturday`
    );
  }
});

test('a plain event on the day happens on that day', async () => {
  const { occursOnDate } = await load();

  const theEvent = {
    title: 'Nasser Bin Hamad: Al-Hidd SC v Malkiya',
    date: '2026-12-12',
    start_date: '2026-12-12',
    end_date: '2026-12-12',
    is_recurring: false,
    recurrence_pattern: null,
  };

  assert.equal(occursOnDate(theEvent as never, SATURDAY), true);
  assert.equal(occursOnDate(theEvent as never, '2026-12-13'), false);
});

test('the DAY OF WEEK is honoured exactly - 0 is Sunday', async () => {
  const { occursOnDate } = await load();

  /*
   * 2026-12-12 is a Saturday. Its day index is 6.
   * 2026-12-13 is a Sunday, index 0.
   * 2026-12-14 is a Monday, index 1.
   * 2026-12-16 is a Wednesday, index 3.
   * 2026-12-17 is a Thursday, index 4.
   * 2026-12-11 is a Friday, index 5.
   */
  /*
   * THE dtstart MUST FALL ON THE NAMED DAY.
   *
   * The code rejects a rule whose dtstart is not on one of its named
   * days - a phrase like "every Friday" on a row that starts on a
   * Sunday is not a rule for this event. So each rule here starts on
   * its own day:
   *
   *   2026-11-06  a Friday
   *   2026-11-01  a Sunday
   *   2026-11-04  a Wednesday
   *   2026-11-05  a Thursday
   *   2026-11-07  a Saturday
   */
  const theFriday = theRow('a Friday event', '2026-11-06', '2026-12-31', [5]);
  /*
   * THE SUNDAY CONVENTION.
   *
   * The codebase's `isoDayOfWeek()` returns 1-7 with Sunday = 7, and
   * the DATABASE FOLLOWS THAT - the three Sunday rows in production
   * carry `byDay: [7]` or `[6, 7]`, and their dtstart is a Sunday.
   *
   * So a Sunday rule is `byDay: [7]`, not `[0]`. The two conventions
   * agree on every day from Monday to Saturday, which is why the
   * Friday/Wednesday/Thursday cases behaved identically under either
   * reading - but they DIFFER for Sunday, and the data uses 7.
   */
  const theSunday = theRow('a Sunday event', '2026-11-01', '2026-12-31', [7]);
  const theWednesday = theRow('a Wednesday event', '2026-11-04', '2026-12-31', [3]);
  const theThursday = theRow('a Thursday event', '2026-11-05', '2026-12-31', [4]);
  const theSaturday = theRow('a Saturday event', '2026-11-07', '2026-12-31', [6]);

  assert.equal(occursOnDate(theFriday as never, '2026-12-11'), true, 'Friday');
  assert.equal(occursOnDate(theFriday as never, SATURDAY), false, 'Friday');

  assert.equal(occursOnDate(theSunday as never, '2026-12-13'), true, 'Sunday');
  assert.equal(occursOnDate(theSunday as never, SATURDAY), false, 'Sunday');

  assert.equal(
    occursOnDate(theWednesday as never, '2026-12-16'),
    true,
    'Wednesday'
  );
  assert.equal(occursOnDate(theWednesday as never, SATURDAY), false, 'Wednesday');

  assert.equal(
    occursOnDate(theThursday as never, '2026-12-17'),
    true,
    'Thursday'
  );
  assert.equal(occursOnDate(theThursday as never, SATURDAY), false, 'Thursday');

  assert.equal(occursOnDate(theSaturday as never, SATURDAY), true, 'Saturday');
  assert.equal(occursOnDate(theSaturday as never, '2026-12-11'), false, 'Saturday');
});

test('the GUARD: an event whose end has passed is not live', async () => {
  const { hasEnded } = await load();

  const theNow = new Date('2026-12-12T16:00:00Z');

  /* ended an hour ago */
  assert.equal(
    hasEnded(
      {
        title: 'a finished event',
        end_at: '2026-12-12T15:00:00Z',
      } as never,
      theNow
    ),
    true
  );

  /* ends in an hour */
  assert.equal(
    hasEnded(
      {
        title: 'a running event',
        end_at: '2026-12-12T17:00:00Z',
      } as never,
      theNow
    ),
    false
  );

  /* no end_at at all - NOT treated as ended */
  assert.equal(
    hasEnded({ title: 'no end', end_at: null } as never, theNow),
    false
  );

  /* an unparseable end_at - NOT treated as ended */
  assert.equal(
    hasEnded({ title: 'bad end', end_at: 'not a date' } as never, theNow),
    false
  );
});
