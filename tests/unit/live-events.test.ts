/**
 * THE LIVE EVENTS RULE.
 *
 * The homepage's live section was removed on 3 Dec 2026 (commit
 * 7ddc5771) and is being restored. The rule it uses is stated in ONE
 * place - src/lib/events/live-events.ts - and these assertions are
 * what holds it there.
 *
 * THE DEFECTS THIS PREVENTS
 * -------------------------
 *
 * 1. COMPARING A BAHRAIN WALL CLOCK AGAINST A UTC INSTANT. Bahrain is
 *    UTC+3. A server that compares 19:00 (Bahrain) against 15:00 (UTC)
 *    shows the wrong events for three hours a day.
 *
 * 2. USING THE ROW'S RANGE INSTEAD OF ITS OCCURRENCE. A weekly event
 *    whose row spans six months is live for two hours on a Thursday -
 *    and for the other four hundred and twenty-nine days it is not
 *    live at all. Reading `starts_at` / `end_at` directly would put
 *    every recurring event permanently "live".
 *
 * 3. SHOWING A THREE-MONTH EXHIBITION AS LIVE. A daily exhibition
 *    that runs until April is live today at 09:00 and not tomorrow.
 *
 * 4. A MISSING END TIME RUNNING FOREVER. The window is 4 hours, and
 *    an evening event never runs past 03:00.
 *
 * 5. INVENTING A TIME. "Check listing" and "till late" are not times.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  liveEventFor,
  liveEventsAt,
  startingSoon,
  occurrencesOn,
  parseRecurrenceRule,
  isRealTime,
  hasConfirmedVenue,
  bahrainDate,
  bahrainWallClock,
  type LiveEventRow,
} from '../../src/lib/events/live-events';

/* ------------------------------------------------------------------ */
/* the fixtures                                                         */
/* ------------------------------------------------------------------ */

/** A plain single event tonight. */
function tonightRow(over: Partial<LiveEventRow> = {}): LiveEventRow {
  return {
    id: 'ev-1',
    title: 'The Element live at Premier Club',
    slug: 'the-element',
    venue_name: 'Premier Club',
    cover_url: 'https://example.test/poster.jpg',
    category: 'concerts',
    date: '2026-12-10',
    start_date: '2026-12-10',
    end_date: '2026-12-10',
    time: '19:00',
    start_time: '19:00:00',
    end_time: '02:30',
    country: 'Bahrain',
    status: 'published',
    is_hidden: false,
    ...over,
  };
}

/** A weekly event that runs every Thursday. */
function weeklyThursdayRow(over: Partial<LiveEventRow> = {}): LiveEventRow {
  return {
    id: 'ev-weekly',
    title: 'The Drunch Society',
    slug: 'drunch-society',
    venue_name: 'Texas Longhorn',
    cover_url: null,
    category: 'dining',
    date: '2026-06-04',
    start_date: '2026-06-04',
    end_date: '2026-12-31',
    time: '17:00',
    start_time: '17:00:00',
    end_time: '23:59',
    country: 'Bahrain',
    status: 'published',
    is_hidden: false,
    is_recurring: true,
    recurrence_pattern: JSON.stringify({
      frequency: 'weekly',
      interval: 1,
      byDay: [4],
      dtstart: '2026-06-04',
      until: '2026-12-31',
      time: '17:00',
    }),
    ...over,
  };
}

/* 2026-12-10 is a THURSDAY. 15:00 UTC = 18:00 Bahrain. */
const AT_18_00_BAHRAIN = new Date('2026-12-10T15:00:00Z');

/* 17:00 UTC = 20:00 Bahrain - the 19:00-02:30 event IS running then. */
const AT_20_00_BAHRAIN = new Date('2026-12-10T17:00:00Z');

/* ------------------------------------------------------------------ */

test('Bahrain is UTC+3: the wall clock is three hours ahead of UTC', () => {
  assert.equal(bahrainDate(AT_18_00_BAHRAIN), '2026-12-10');
  assert.equal(bahrainWallClock(AT_18_00_BAHRAIN).theTime, '18:00');
  /* 21:00 UTC is already the next day in Bahrain */
  assert.equal(bahrainDate(new Date('2026-12-10T21:30:00Z')), '2026-12-11');
  assert.equal(bahrainWallClock(new Date('2026-12-10T21:30:00Z')).theTime, '00:30');
});

test('an event running now IS live', () => {
  const e = liveEventFor(tonightRow(), AT_20_00_BAHRAIN);
  assert.ok(e, 'the 19:00-02:30 event must be live at 20:00 Bahrain');
  assert.equal(e!.theStartTime, '19:00');
  assert.equal(e!.theDate, '2026-12-10');
});

test('an event that has not started is NOT live', () => {
  assert.equal(liveEventFor(tonightRow(), new Date('2026-12-10T12:00:00Z')), null);
});

test('an event that has finished is NOT live', () => {
  /* 06:00 Bahrain on the 11th - the event ended at 02:30 */
  assert.equal(liveEventFor(tonightRow(), new Date('2026-12-11T03:00:00Z')), null);
});

test('the end time past midnight is treated as the next day', () => {
  /* 23:00 UTC on the 10th = 02:00 Bahrain on the 11th */
  const e = liveEventFor(tonightRow(), new Date('2026-12-10T23:00:00Z'));
  assert.ok(e, 'at 02:00 Bahrain on the 11th the 19:00-02:30 event is still running');
  /* and it is NOT live at 03:00 Bahrain on the 11th */
  assert.equal(liveEventFor(tonightRow(), new Date('2026-12-11T00:00:00Z')), null);
});

test('NO END TIME: live for four hours after the start', () => {
  const row = tonightRow({ id: 'no-end', end_time: null, start_time: '18:00:00', time: '18:00' });
  /* 18:00 Bahrain - the start */
  assert.ok(liveEventFor(row, AT_18_00_BAHRAIN));
  /* 21:30 Bahrain - inside the four-hour window */
  assert.ok(liveEventFor(row, new Date('2026-12-10T18:30:00Z')));
  /* 22:15 Bahrain - outside it */
  assert.equal(liveEventFor(row, new Date('2026-12-10T19:15:00Z')), null);
});

test('NO END TIME: an evening event never runs past 03:00', () => {
  /* a 23:00 start with a four-hour tail would reach 03:00 */
  const row = tonightRow({ id: 'late', end_time: null, start_time: '23:00:00', time: '23:00' });
  const e = liveEventFor(row, new Date('2026-12-10T20:30:00Z')); // 23:30 Bahrain
  assert.ok(e, 'the event is live at 23:30 Bahrain');
  assert.equal(e!.theHasNoEndTime, true);
  /* the end is the 03:00 cutoff, not 03:00 + 4 hours */
  assert.ok(
    new Date(e!.theEndsAt).getTime() <= new Date('2026-12-11T00:00:00Z').getTime(),
    `the end must be 03:00 Bahrain, not ${e!.theEndsAt}`
  );
});

test('a RECURRING event uses todays OCCURRENCE, never the whole range', () => {
  const row = weeklyThursdayRow();
  /* the row spans 2026-06-04 to 2026-12-31 - six months */
  assert.ok((row.end_date || '') > '2026-12-10', 'the row really does span months');
  /* 2026-12-10 IS a Thursday, so it happens today */
  assert.equal(occurrencesOn(row, '2026-12-10').length, 1);
  /* and it is live at 18:00 Bahrain today */
  const e = liveEventFor(row, AT_18_00_BAHRAIN);
  assert.ok(e, 'the Thursday event is live on the Thursday');
  assert.equal(e!.theIsRecurring, true);
  /* the occurrence, not the range */
  assert.equal(e!.theStartsAt, '2026-12-10T14:00:00.000Z');
});

test('a RECURRING event is NOT live on a day its rule excludes', () => {
  const row = weeklyThursdayRow();
  /* 2026-12-11 is a FRIDAY - the rule says Thursday */
  assert.equal(occurrencesOn(row, '2026-12-11').length, 0);
  assert.equal(liveEventFor(row, new Date('2026-12-11T15:00:00Z')), null);
});

test('a three-month EXHIBITION is live only at its own time', () => {
  const row = tonightRow({
    id: 'exhibition',
    title: 'Isa Al Kabeer Exhibition',
    date: '2026-10-21',
    start_date: '2026-10-21',
    end_date: '2027-04-21',
    time: '09:00',
    start_time: null,
    end_time: null,
    is_recurring: true,
    recurrence_pattern: JSON.stringify({
      frequency: 'daily',
      interval: 1,
      byDay: [],
      dtstart: '2026-10-21',
      until: '2027-04-21',
      time: '09:00',
      confirmedBy: 'human',
    }),
  });
  /* 09:00 Bahrain - live */
  assert.ok(liveEventFor(row, new Date('2026-12-10T06:00:00Z')));
  /* 18:00 Bahrain - the exhibition is over for the day */
  assert.equal(liveEventFor(row, AT_18_00_BAHRAIN), null);
});

test('a CANCELLED or unapproved event is never live', () => {
  assert.equal(liveEventFor(tonightRow({ status: 'draft' }), AT_18_00_BAHRAIN), null);
  assert.equal(liveEventFor(tonightRow({ status: 'cancelled' }), AT_18_00_BAHRAIN), null);
  assert.equal(liveEventFor(tonightRow({ is_hidden: true }), AT_18_00_BAHRAIN), null);
});

test('an event whose TIME IS UNKNOWN is never live, and no time is invented', () => {
  for (const bad of ['Check listing', 'TBA', 'till late', 'ongoing', 'TBD', 'varies']) {
    const row = tonightRow({ id: `bad-${bad}`, time: bad, start_time: null, end_time: null });
    assert.equal(liveEventFor(row, AT_18_00_BAHRAIN), null, `"${bad}" must not be live`);
  }
});

test('isRealTime rejects the words that are not times', () => {
  assert.equal(isRealTime('19:00'), true);
  assert.equal(isRealTime('19:00:00'), true);
  assert.equal(isRealTime('Check listing'), false);
  assert.equal(isRealTime('till late'), false);
  assert.equal(isRealTime(null), false);
  assert.equal(isRealTime(''), false);
});

test('an event with NO CONFIRMED VENUE is not live - it cannot be acted on', () => {
  /*
   * "Winter Village Returns to The Avenues" came through with
   * venue_name: null and rendered as a card reading "TBA".
   */
  const noVenue = tonightRow({ id: 'no-venue', venue_name: null });
  assert.equal(liveEventFor(noVenue, AT_20_00_BAHRAIN), null);
  /* and it is not in the "starting soon" list either */
  assert.equal(
    startingSoon([noVenue], AT_18_00_BAHRAIN, 6).length,
    0
  );
  /* an empty string is the same as none */
  assert.equal(liveEventFor(tonightRow({ id: 'e', venue_name: '' }), AT_20_00_BAHRAIN), null);
  /* and a venue the source itself called unknown is not confirmed */
  assert.equal(liveEventFor(tonightRow({ id: 't', venue_name: 'TBA' }), AT_20_00_BAHRAIN), null);
  /* a real venue is live */
  assert.ok(liveEventFor(tonightRow({ id: 'v', venue_name: 'Premier Club' }), AT_20_00_BAHRAIN));
});

test('hasConfirmedVenue rejects an unknown venue and accepts a real one', () => {
  assert.equal(hasConfirmedVenue({ id: 'a', venue_name: null }), false);
  assert.equal(hasConfirmedVenue({ id: 'b', venue_name: '  ' }), false);
  assert.equal(hasConfirmedVenue({ id: 'c', venue_name: 'TBA' }), false);
  assert.equal(hasConfirmedVenue({ id: 'd', venue_name: 'to be announced' }), false);
  assert.equal(hasConfirmedVenue({ id: 'e', venue_name: 'Premier Club' }), true);
  assert.equal(hasConfirmedVenue({ id: 'f', venue_name: 'Beyon Al Dana Amphitheatre' }), true);
});

test('an INTERNATIONAL event is never in the live section', () => {
  assert.equal(liveEventFor(tonightRow({ country: 'UAE' }), AT_20_00_BAHRAIN), null);
  /* a row with NO country IS Bahrain - a row is never excluded for
     lacking a tag */
  assert.ok(liveEventFor(tonightRow({ country: null }), AT_20_00_BAHRAIN));
});

test('liveEventsAt returns every live event, soonest first', () => {
  const rows = [
    tonightRow({ id: 'b', title: 'later', start_time: '21:00:00', time: '21:00' }),
    tonightRow({ id: 'a', title: 'sooner', start_time: '19:00:00', time: '19:00' }),
    tonightRow({ id: 'c', title: 'tomorrow', start_date: '2026-12-11', date: '2026-12-11' }),
  ];
  /* at 22:00 Bahrain both of tonight's events are running */
  const live = liveEventsAt(rows, new Date('2026-12-10T19:00:00Z'));
  assert.equal(live.length, 2);
  assert.equal(live[0].title, 'sooner', 'the soonest first');
  assert.equal(live[1].title, 'later');
});

test('startingSoon returns the NEXT events when nothing is live', () => {
  const rows = [
    tonightRow({ id: 'a', start_time: '19:00:00', time: '19:00' }),
    tonightRow({ id: 'b', start_time: '23:00:00', time: '23:00' }),
    tonightRow({ id: 'c', start_time: '23:59:00', time: '23:59' }),
  ];
  /* at 15:00 Bahrain - nothing is live yet */
  const at = new Date('2026-12-10T12:00:00Z');
  const live = liveEventsAt(rows, at);
  assert.equal(live.length, 0, 'nothing is live at 15:00 Bahrain');
  /*
   * at 15:00 Bahrain the next six hours end at 21:00 Bahrain, so only
   * the 19:00 event is inside the window. The 23:00 one is eight hours
   * away and the 23:59 one is nearly nine.
   */
  const soon = startingSoon(rows, at, 6);
  assert.equal(soon.length, 1, 'the next six hours');
  assert.equal(soon[0].theStartTime, '19:00');

  /* a twelve-hour window reaches the 23:00 and 23:59 events too */
  const wider = startingSoon(rows, at, 12);
  assert.equal(wider.length, 3);
  assert.equal(wider[0].theStartTime, '19:00');
  assert.equal(wider[1].theStartTime, '23:00');
  assert.equal(wider[2].theStartTime, '23:59');
});

test('the recurrence rule is parsed from the column', () => {
  const rule = parseRecurrenceRule(weeklyThursdayRow());
  assert.ok(rule);
  assert.equal(rule!.frequency, 'weekly');
  assert.deepEqual(rule!.byDay, [4]);
  assert.equal(rule!.until, '2026-12-31');
});

test('a row with no rule is a single event on its own dates', () => {
  assert.equal(parseRecurrenceRule(tonightRow()), null);
  assert.deepEqual(occurrencesOn(tonightRow(), '2026-12-10'), ['2026-12-10']);
  assert.deepEqual(occurrencesOn(tonightRow(), '2026-12-11'), []);
});
