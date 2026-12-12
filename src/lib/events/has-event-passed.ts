/**
 * HAS THIS EVENT PASSED?
 *
 * WHY THIS EXISTS
 * ---------------
 * Brief Sec 10.1.3, decided 6 Dec 2026:
 *
 *   "So, for any event whose end date has passed:
 *      1. Set `noindex, follow` on the page.
 *      2. Remove it from `sitemap.xml` immediately.
 *      3. Keep the URL alive and returning 200. Do not 404 or delete it -
 *         it may carry inbound links, and breaking a linked URL is a
 *         separate harm. `noindex` is enough.
 *      4. Set `eventStatus` honestly in schema and show the reader
 *         plainly that the event has passed, with a link to what is on
 *         now.
 *      5. Never list an expired event on any present-tense page."
 *
 * The listing pages and the sitemap already exclude expired events. The
 * DETAIL PAGE did not: it kept publishing
 * `<meta name="robots" content="index, follow"/>` for events that had
 * already finished, which invited Google to index pages whose only
 * content is "this event is over".
 *
 * Measured live on 2026-12-12, all HTTP 200:
 *   /events/raffah-media-festival-raffah-media-festival
 *   /events/national-day-festival-national-day-festival
 *   /events/celebrate-bahrain-closing-festivities-celebrate-bahrain-closing-festivities
 * each with `index, follow`.
 *
 * WHICH DATE DECIDES IT
 * ---------------------
 * An event is over when its END has passed. For a single-day event the end
 * is its own date; for a multi-day event it is `end_date`. The end_date is
 * authoritative when it exists, because a multi-day festival is still
 * running on its start date.
 *
 * BAHRAIN'S TODAY, NOT UTC'S
 * ---------------------------
 * Bahrain is UTC+3 with no daylight saving. The instant boundary matters
 * for an event that ends late: an event whose end is 23:00 Bahrain on the
 * 11th is over on the 11th, but in UTC that moment is 20:00 on the 11th
 * and a naive `new Date().toISOString().slice(0, 10)` would still say the
 * 11th for three more hours - and would say the 12th for events that end
 * after 03:00 local, which would keep a dead event indexable for a whole
 * extra day.
 *
 * The comparison is done in Bahrain's calendar date, not in UTC.
 */

/** Bahrain is UTC+3 all year, with no daylight saving. */
export const BAHRAIN_UTC_OFFSET_HOURS = 3;

/**
 * Today's calendar date in Bahrain, as "YYYY-MM-DD".
 *
 * Computed from the current instant plus the fixed +3 hours, then read in
 * UTC fields - which ARE Bahrain wall clock.
 */
export function bahrainToday(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + BAHRAIN_UTC_OFFSET_HOURS * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return (
    `${shifted.getUTCFullYear()}-${p(shifted.getUTCMonth() + 1)}-${shifted.getUTCDate()}`
  );
}

/**
 * The calendar date on which this event stops running.
 *
 * `end_date` when the row has one, otherwise the start date, otherwise
 * the `date` column. Returns null when the row carries no usable date, in
 * which case the event is NOT treated as expired - an unknown end is not
 * evidence of a passed end, and noindexing a live event would be its own
 * harm.
 */
export function eventEndDate(event: {
  end_date?: string | null;
  start_date?: string | null;
  date?: string | null;
}): string | null {
  const pick = (v?: string | null): string | null => {
    if (!v) return null;
    const s = v.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
  };
  return pick(event.end_date) ?? pick(event.start_date) ?? pick(event.date) ?? null;
}

/**
 * Has this event already finished?
 *
 * True when its end date is strictly before today's date in Bahrain.
 *
 * An event whose end date is TODAY has not passed yet - it is running
 * now, or ran today. Strictly-before is the only correct comparison, and
 * it is what keeps an event that ends tonight indexable for its whole
 * final day.
 */
export function hasEventPassed(
  event: { end_date?: string | null; start_date?: string | null; date?: string | null },
  now: Date = new Date()
): boolean {
  const end = eventEndDate(event);
  if (!end) return false;
  const today = bahrainToday(now);
  return end < today;
}
