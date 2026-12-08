/**
 * THE PLATINUMLIST CANCELLATION RULE.
 *
 * THE DEFECT THIS PREVENTS
 * ------------------------
 * On 8 December 2026 Shareef found "Max Amini live in Bahrain" still
 * listed on bahrainnights.com with the OLD date, after Platinumlist
 * cancelled it for that date. Clicking "Get Tickets" took the visitor
 * to a Platinumlist page that said the event was taken down.
 *
 * The Platinumlist API has no "cancelled" status. The vocabulary is
 * exactly "on sale", "approved" and "sold out" - so a cancelled event
 * is DELETED from the API, and the only signal is that it is gone.
 *
 * AND ABSENCE ALONE IS NOT ENOUGH
 * -------------------------------
 * The API answers two different things for a row that is missing from
 * the feed:
 *
 *     HTTP 404  "Event not found"     DELETED or CANCELLED
 *     HTTP 403  "You have no access"   EXISTS, and is ON SALE - our
 *                                      affiliate account cannot see it
 *
 * Measured on the live API, 24 upcoming rows were missing from the
 * feed: 4 were 404, 19 were 403 and 1 was simply missing from a feed
 * page. Deactivating on absence alone would have taken 19 live,
 * sellable events off the site - including "Friday - Cielo Oriental
 * Night", a live Bahrain weekly night that is marked "Exclusive" on
 * Platinumlist and shows "Fri 25 Dec, Doors 20:00, Start 21:00" on its
 * public page.
 *
 * So the rule is: deactivate only when the API CONFIRMS a 404, and
 * only when the row is still UPCOMING.
 *
 * RUN IT
 * ------
 *     npx tsx --test tests/unit/platinumlist-cancellation.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

/** What the API answered for a row that is not in the feed. */
type ApiAnswer = 404 | 403 | 200 | 'no-answer';

/** A row of ours, as the deactivation sees it. */
interface Candidate {
  id: string;
  source_event_id: string;
  start_date: string | null;
  end_date: string | null;
}

/**
 * THE RULE, copied from the sync route.
 *
 * A row is deactivated when BOTH hold:
 *
 *   1. it is not in the feed
 *   2. the API CONFIRMS it with a 404 - a 403 means it exists and is
 *      on sale, and 200 means the feed page was simply incomplete
 *   3. it is still UPCOMING - a finished event keeps its page, because
 *      Google has indexed it
 */
function shouldDeactivate(
  candidate: Candidate,
  inFeed: Set<string>,
  apiAnswer: ApiAnswer,
  today: string
): boolean {
  if (inFeed.has(String(candidate.source_event_id))) return false;
  if (apiAnswer !== 404) return false;
  const endsOn = candidate.end_date || candidate.start_date;
  if (!endsOn || endsOn < today) return false;
  return true;
}

const TODAY = '2026-12-08';

test('a cancelled event is deactivated', () => {
  const row: Candidate = {
    id: 'r1',
    source_event_id: '107375',
    start_date: '2026-12-31',
    end_date: '2026-12-31',
  };
  assert.equal(shouldDeactivate(row, new Set(), 404, TODAY), true);
});

test('an event that is restricted to our affiliate account is NOT deactivated', () => {
  // "Friday - Cielo Oriental Night" - a live Bahrain weekly night.
  const row: Candidate = {
    id: 'r2',
    source_event_id: '108967',
    start_date: '2026-11-13',
    end_date: '2026-12-26',
  };
  assert.equal(shouldDeactivate(row, new Set(), 403, TODAY), false);
});

test('an event the API can still see is NOT deactivated', () => {
  // The feed page was simply incomplete.
  const row: Candidate = {
    id: 'r3',
    source_event_id: '110344',
    start_date: '2026-12-31',
    end_date: '2027-01-01',
  };
  assert.equal(shouldDeactivate(row, new Set(), 200, TODAY), false);
});

test('an event that did not answer is NOT deactivated', () => {
  const row: Candidate = {
    id: 'r4',
    source_event_id: '999999',
    start_date: '2026-12-20',
    end_date: '2026-12-20',
  };
  assert.equal(shouldDeactivate(row, new Set(), 'no-answer', TODAY), false);
});

test('an event still in the feed is NOT deactivated', () => {
  const row: Candidate = {
    id: 'r5',
    source_event_id: '110094',
    start_date: '2026-12-27',
    end_date: '2026-12-27',
  };
  assert.equal(shouldDeactivate(row, new Set(['110094']), 404, TODAY), false);
});

test('a FINISHED event is NOT deactivated', () => {
  // It keeps its page, because Google has indexed it.
  const row: Candidate = {
    id: 'r6',
    source_event_id: '100000',
    start_date: '2026-01-10',
    end_date: '2026-01-10',
  };
  assert.equal(shouldDeactivate(row, new Set(), 404, TODAY), false);
});

test('a row with no date at all is NOT deactivated', () => {
  const row: Candidate = {
    id: 'r7',
    source_event_id: '100001',
    start_date: null,
    end_date: null,
  };
  assert.equal(shouldDeactivate(row, new Set(), 404, TODAY), false);
});

test('an event ending TODAY is still upcoming and IS deactivated', () => {
  // The boundary: an event whose end_date is today has not finished.
  const row: Candidate = {
    id: 'r8',
    source_event_id: '100002',
    start_date: '2026-12-08',
    end_date: '2026-12-08',
  };
  assert.equal(shouldDeactivate(row, new Set(), 404, TODAY), true);
});

test('an event that ended YESTERDAY is NOT deactivated', () => {
  const row: Candidate = {
    id: 'r9',
    source_event_id: '100003',
    start_date: '2026-12-07',
    end_date: '2026-12-07',
  };
  assert.equal(shouldDeactivate(row, new Set(), 404, TODAY), false);
});
