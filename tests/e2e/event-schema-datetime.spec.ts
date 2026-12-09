/**
 * FAILING TEST — the JSON-LD Event builder must not invent a time, and every
 * datetime it emits must carry the +03:00 Bahrain offset.
 *
 * WHY THIS TEST EXISTS
 * --------------------
 * src/components/SEO/EventSchema.tsx:127-146 defines a LOCAL helper:
 *
 *     const formatDateTime = (date, time, isEndTime) => {
 *       if (time && !time.toLowerCase().includes('tba')) { ...builds HH:MM:00... }
 *       // Default: 7 PM start, 11:59 PM end
 *       return isEndTime ? `${date}T23:59:00` : `${date}T19:00:00`;
 *     };
 *
 * Two defects live in those 20 lines:
 *
 *   1. It INVENTS A TIME. When the source states no time, it emits a fabricated
 *      19:00 start / 23:59 end. That is the brief Sec 2.16 (never fabricate) and
 *      Sec 9 rule 4 (omit the field entirely rather than guess).
 *   2. It EMITS NO OFFSET. Every datetime it builds is `YYYY-MM-DDTHH:MM:00`
 *      with no `+03:00`. The brief Sec 9 rule 1 requires the Bahrain offset on
 *      every startDate and endDate.
 *
 * Measured live on 6 Dec 2026 across 25 event detail pages:
 *   - 2 pages emitted a fabricated T19:00:00 start
 *   - 11 pages emitted a fabricated T23:59 end
 *   - 25 pages emitted startDate with NO +03:00 offset
 *
 * WHY THIS IS A BLACK-BOX TEST
 * ----------------------------
 * `formatDateTime` is a local function inside the component, so it cannot be
 * imported. Asserting on the RENDERED JSON-LD is also the stronger assertion:
 * it tests what Google actually reads, not an internal helper.
 *
 * Per brief Sec 13.2 item 1, Max owns src/components/ and is extracting the
 * JSON-LD builders to src/lib/schema/. Once that exists Premiera owns the
 * builders, and this file should additionally unit-test the extracted helper
 * directly. Until then this file is the machine-checkable statement of the
 * defect — a failing test cannot be mis-implemented, and it cannot be argued
 * with in prose.
 *
The SECOND emitter, found on 6 Dec 2026 (measured, not inferred):

  src/components/SEO/EventListSchema.tsx:45
      startDate: event.start_date || event.date || new Date().toISOString(),

  On /events the page maps `start_date: event.rawDate` into this component
  (src/app/events/page.tsx:561). rawDate is a BARE CALENDAR DATE ("2026-12-08").
  A bare date string is parsed by JS as UTC MIDNIGHT, so the schema emits
  "2026-12-08 at UTC midnight (offset +00:00)" - a midnight the source never
  stated, in the
  WRONG timezone. Measured on the live /events page: all 20 event datetimes
  carry +00:00, none carry +03:00.

  The database already holds the CORRECT instant in `starts_at`
  (e.g. the 10th at 06:00 UTC for an event whose Bahrain wall-clock start
  is 09:00). The fix is to publish `starts_at`/`end_at` - the same lesson as
  resolveEventTimes: the read path must use the stored instant, not re-derive
  one from a bare date.
 *
 * THIS TEST IS EXPECTED TO FAIL TODAY. That is the point of it.
 *
 * Run: npx playwright test tests/e2e/event-schema-datetime.spec.ts --project=chromium
 */

import { test, expect } from '@playwright/test';

const HOST = 'https://www.bahrainnights.com';

/** Every schema datetime must carry the Bahrain offset. */
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?\+03:00$/;

/** The times the builder must never invent. */
const FABRICATED_TIMES = ['T19:00:00', 'T23:59:00', 'T23:59:59', 'T00:00:00'];

type JsonNode = Record<string, unknown>;

function collectEventNodes(node: unknown, out: JsonNode[] = []): JsonNode[] {
  if (Array.isArray(node)) {
    for (const item of node) collectEventNodes(item, out);
    return out;
  }
  if (!node || typeof node !== 'object') return out;
  const obj = node as JsonNode;
  const type = obj['@type'];
  const isEvent =
    type === 'Event' ||
    (Array.isArray(type) && type.includes('Event')) ||
    (typeof type === 'string' && type.endsWith('Event'));
  if (isEvent) out.push(obj);
  for (const value of Object.values(obj)) collectEventNodes(value, out);
  return out;
}

test.describe('Event JSON-LD: no invented times, always +03:00', () => {
  test('no event schema node emits a fabricated default time', async ({ page }) => {
    await page.goto(`${HOST}/events`, { waitUntil: 'domcontentloaded' });

    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(blocks.length, 'the events page emits JSON-LD').toBeGreaterThan(0);

    const offenders: string[] = [];
    let eventNodes = 0;
    for (const raw of blocks) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        continue;
      }
      for (const node of collectEventNodes(parsed)) {
        eventNodes += 1;
        for (const key of ['startDate', 'endDate']) {
          const value = node[key];
          if (typeof value !== 'string') continue;
          const fabricated = FABRICATED_TIMES.find((t) => value.includes(t));
          if (fabricated) {
            offenders.push(`${key}=${value} (fabricated ${fabricated})`);
          }
        }
      }
    }

    expect(eventNodes, 'event schema nodes found').toBeGreaterThan(0);
    expect(
      offenders,
      `schema datetimes with a fabricated time: ${offenders.slice(0, 8).join(', ')}`,
    ).toEqual([]);
  });

  test('every event schema datetime carries the +03:00 Bahrain offset', async ({ page }) => {
    await page.goto(`${HOST}/events`, { waitUntil: 'domcontentloaded' });

    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(blocks.length, 'the events page emits JSON-LD').toBeGreaterThan(0);

    const offenders: string[] = [];
    for (const raw of blocks) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        continue;
      }
      for (const node of collectEventNodes(parsed)) {
        for (const key of ['startDate', 'endDate']) {
          const value = node[key];
          // Only a full ISO datetime is in scope. A bare DATE ("2026-12-20") is
          // a different defect (it means midnight) and is asserted separately.
          if (typeof value !== 'string') continue;
          if (!/T\d{2}:\d{2}/.test(value)) continue;
          if (!ISO_WITH_OFFSET.test(value)) {
            offenders.push(`${key}=${value}`);
          }
        }
      }
    }

    expect(
      offenders,
      `schema datetimes missing +03:00: ${offenders.slice(0, 8).join(', ')}`,
    ).toEqual([]);
  });

  test('an event with no stated time has no time in its schema', async ({ page }) => {
    // Find an event on the site whose source carries no time. The National Day
    // Festival and the Bahrain Calendar multi-day festivals are the known
    // cases; this asserts the rule generically over whatever the page renders.
    await page.goto(`${HOST}/events`, { waitUntil: 'domcontentloaded' });

    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    const offenders: string[] = [];
    for (const raw of blocks) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        continue;
      }
      for (const node of collectEventNodes(parsed)) {
        const start = node['startDate'];
        const end = node['endDate'];
        // If a node has an end but no start, or a start at a fabricated default
        // with an end at a fabricated default, the times were invented.
        if (typeof start === 'string' && typeof end === 'string') {
          const bothFabricated =
            FABRICATED_TIMES.some((t) => start.includes(t)) &&
            FABRICATED_TIMES.some((t) => end.includes(t));
          if (bothFabricated) {
            offenders.push(`start=${start} end=${end}`);
          }
        }
      }
    }

    expect(
      offenders,
      `events with both a fabricated start and a fabricated end: ${offenders.slice(0, 5).join(', ')}`,
    ).toEqual([]);
  });
});
