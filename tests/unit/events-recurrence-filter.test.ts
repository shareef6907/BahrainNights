/**
 * THE TODAY FILTER AND THE RECURRENCE.
 *
 * The bug: on Saturday 12 Dec, /events?filter=today listed Friday
 * brunches, a Wednesday jazz night and a Thursday drunch.
 *
 * The recurrence DATA was correct. The FILTERS were not:
 *
 *   - the homepage uses `occurrencesOn()`, which honours `byDay`
 *   - the /events listing used a plain date-RANGE overlap, which does
 *     not - and a weekly event's row spans weeks, so it matched every
 *     day in that range
 *
 * Two filters, one of them unaware of recurrence. THAT duplication was
 * the defect - the same shape as the venue field whitelist that
 * silently dropped menu_url.
 *
 * So there is now ONE shared predicate, and both use it.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(process.cwd(), 'src');

function read(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

const LIVE = 'lib/events/live-events.ts';
const CLIENT = 'components/events/EventsPageClient.tsx';
const WEEKEND = 'app/events/this-weekend/page.tsx';
const FIELDS = 'lib/public-fields.ts';

/** The rows, as the database holds them. Convention 0 = Sunday. */
const THE_ROWS = {
  jazz: {
    title: 'Live Jazz at Belle',
    start_date: '2026-11-11',
    end_date: '2026-12-31',
    is_recurring: true,
    recurrence_pattern: JSON.stringify({
      frequency: 'weekly',
      interval: 1,
      byDay: [3],
      dtstart: '2026-11-11',
      until: '2026-12-31',
      time: '19:00:00',
    }),
  },
  cielo: {
    title: 'Friday - Cielo Oriental',
    start_date: '2026-11-13',
    end_date: '2026-12-26',
    is_recurring: true,
    recurrence_pattern: JSON.stringify({
      frequency: 'weekly',
      interval: 1,
      byDay: [5],
      dtstart: '2026-11-13',
      until: '2026-12-26',
      time: '20:00',
    }),
  },
  tiki: {
    title: 'Tiki Brunch',
    start_date: '2025-05-16',
    end_date: '2026-12-25',
    is_recurring: true,
    recurrence_pattern: JSON.stringify({
      frequency: 'weekly',
      interval: 1,
      byDay: [5],
      dtstart: '2025-05-16',
      until: '2026-12-25',
      time: '13:00:00',
    }),
  },
  wembley: {
    title: 'Friday Brunch at Wembley',
    start_date: '2026-12-04',
    end_date: '2026-12-18',
    is_recurring: true,
    recurrence_pattern: JSON.stringify({
      frequency: 'weekly',
      interval: 1,
      byDay: [5],
      dtstart: '2026-12-04',
      until: '2026-12-18',
      time: '12:00:00',
    }),
  },
  drunch: {
    title: 'The Drunch Society',
    start_date: '2026-06-04',
    end_date: '2026-12-31',
    is_recurring: true,
    recurrence_pattern: JSON.stringify({
      frequency: 'weekly',
      interval: 1,
      byDay: [4],
      dtstart: '2026-06-04',
      until: '2026-12-31',
      time: '17:00:00',
    }),
  },
  village: {
    title: 'Winter Village Returns to The Avenues',
    start_date: '2026-11-05',
    end_date: '2026-12-31',
    is_recurring: true,
    recurrence_pattern: JSON.stringify({
      frequency: 'daily',
      interval: 1,
      byDay: [],
      dtstart: '2026-11-05',
      until: '2026-12-31',
      time: '16:00',
      confirmedBy: 'human',
    }),
  },
  farmers: {
    title: 'Farmers Market',
    start_date: '2026-12-05',
    end_date: '2027-02-13',
    is_recurring: true,
    recurrence_pattern: JSON.stringify({
      frequency: 'weekly',
      interval: 1,
      byDay: [6],
      dtstart: '2026-12-05',
      until: '2027-02-13',
      time: '08:00',
    }),
  },
};

test('the shared predicate EXISTS and is exported from live-events.ts', () => {
  const src = read(LIVE);
  assert.match(src, /export function occursOnDate\(/);
  assert.match(src, /export function hasEnded\(/);
});

test('the shared predicate is BUILT ON occurrencesOn, not a rewrite of it', () => {
  const src = read(LIVE);
  /*
   * It must delegate to `occurrencesOn()`. A copy would drift - and a
   * drifted copy is exactly how the two filters became different.
   */
  const theFunction = src.slice(
    src.indexOf('export function occursOnDate('),
    src.indexOf('export function occursOnDate(') + 1200
  );
  assert.match(
    theFunction,
    /occurrencesOn\(/,
    'occursOnDate must be built on occurrencesOn'
  );
  /* and it must NOT re-implement the rule */
  assert.doesNotMatch(theFunction, /byDay/, 'it must not parse the rule itself');
});

test('the listing uses the SHARED predicate, not its own date overlap', () => {
  const src = read(CLIENT);

  /* it imports the shared one */
  assert.match(src, /import \{ occursOnDate \} from '@\/lib\/events\/live-events'/);

  /* and the helper consults it */
  assert.match(src, /occursOnDate\(/);

  /* the plain range overlap survives, but ONLY for a non-recurring row */
  assert.match(src, /if \(event\.isRecurring \|\| event\.recurrencePattern\)/);
});

test('the TODAY case ALWAYS checks the occurrence', () => {
  const src = read(CLIENT);

  const theStart = src.indexOf("case 'today': {");
  assert.ok(theStart > 0, 'the today case must exist');
  const theCase = src.slice(theStart, theStart + 2200);

  /*
   * THE BUG. The old code only reached the date-overlap check when the
   * row had NO timestamps at all. A row that HAS timestamps never
   * consulted its recurrence.
   */
  assert.doesNotMatch(
    theCase,
    /if \(eventEndMs === null && eventStartMs === null\)/,
    'the today case must not skip the occurrence check when timestamps exist'
  );

  /* and the occurrence check runs unconditionally */
  assert.match(
    theCase,
    /if \(!isEventActiveDuring\(todayISO, todayISO\)\) return false;/
  );
});

test('the listing select CARRIES the recurrence', () => {
  const src = read(FIELDS);
  const theStart = src.indexOf('export const PUBLIC_EVENT_LISTING_FIELDS');
  assert.ok(theStart > 0);
  const theList = src.slice(theStart, theStart + 2200);

  assert.match(theList, /'is_recurring'/);
  assert.match(theList, /'recurrence_pattern'/);
});

test('the this-weekend page filters by OCCURRENCE too', () => {
  const src = read(WEEKEND);

  assert.match(src, /import \{ occursOnDate \} from '@\/lib\/events\/live-events'/);
  assert.match(src, /occursOnDate\(/);

  /*
   * The old filter was on the ROW's date, which is not the occurrence.
   *
   * The check is on the CODE lines only - the comment in the page
   * explains what changed, and it legitimately quotes the old filter.
   */
  const theCode = src
    .split('\n')
    .filter((l) => !l.trim().startsWith('*') && !l.trim().startsWith('//'))
    .join('\n');

  assert.doesNotMatch(
    theCode,
    /\.gte\('date', friday\)/,
    "the weekend page must not filter on the row's start date"
  );
});

test('the guard: an event that has ENDED is never live', () => {
  const src = read(LIVE);

  /* the guard is in the live path */
  const theLive = src.slice(src.indexOf('export function liveEventFor('));
  assert.match(
    theLive.slice(0, 2000),
    /if \(hasEnded\(row, at\)\) return null;/,
    'liveEventFor must reject an ended event'
  );

  /* and in the starting-soon path */
  const theSoon = src.slice(src.indexOf('export function startingSoon('));
  assert.match(
    theSoon.slice(0, 2000),
    /if \(hasEnded\(row, at\)\) continue;/,
    'startingSoon must reject an ended event'
  );
});

test('the guard does NOT hide a row with no end_at', () => {
  const src = read(LIVE);
  const theGuard = src.slice(
    src.indexOf('export function hasEnded('),
    src.indexOf('export function hasEnded(') + 900
  );
  /*
   * Some rows - the older imports, and the calendar source's rows -
   * have no end instant. Guessing that they are finished would hide
   * real events.
   */
  assert.match(theGuard, /if \(!row\.end_at\) return false;/);
});
