/**
 * THE ONE COUNT MODULE.
 *
 * On 3 Dec 2026 the homepage hero said "26 local events" while the /events
 * page said "45 events found". Both were true of a DIFFERENT filter:
 *
 *   hero    -> status=published, is_hidden=false, country=Bahrain,
 *              (start_date >= today OR date >= today)
 *   /events -> status=published, is_hidden=false, country=Bahrain,
 *              end_at > now
 *
 * The hero's rule counts events that START today or later. The events page's
 * rule counts events that have NOT ALREADY ENDED. The difference is every
 * multi-day event that began before today and is still running — 19 of them
 * on that day, including seven Bahrain Calendar rows.
 *
 * For a what's-on site the /events rule is the right one: a festival that
 * started last week and runs until Sunday is exactly what a visitor looking
 * for "tonight" is looking for. Shareef's decision, 3 Dec 2026.
 *
 * Two call sites defining "local events" differently is how a site ends up
 * telling a visitor two different numbers for the same list.
 *
 * ── THE RULES ───────────────────────────────────────────────────────────────
 *
 * A LOCAL EVENT is:
 *   - published              (status = 'published')
 *   - not hidden             (is_hidden = false)
 *   - in Bahrain             (country = 'Bahrain')
 *   - has NOT already ended  (end_at > now)
 *
 * An INTERNATIONAL EVENT is:
 *   - published              (status = 'published')
 *   - active                 (is_active = true)
 *   - not hidden             (is_hidden = false)
 *   - NOT in Bahrain         (country != 'Bahrain')
 *   - has NOT already ended  (end_at > now)
 *   - started within the international listing's six-month window
 *
 * ── THE SIX-MONTH WINDOW LIVES IN EXACTLY ONE PLACE ────────────────────────
 *
 * It is the JavaScript `applyPostFilter` inside `getInternationalEvents()`.
 * It is deliberately NOT re-expressed in SQL.
 *
 * An earlier attempt did exactly that, and produced a count of 640 against a
 * parent set of 535 — a SUBSET LARGER THAN ITS SUPERSET, which is
 * impossible, and was the proof that the SQL re-expression was wrong. A
 * second implementation of the same window is a second thing that can drift;
 * a count that disagrees with the page it claims to describe is worse than no
 * count at all.
 *
 * So every international surface — the /international listing, the homepage
 * hero, the regional page — takes its list AND its count from
 * `getInternationalEvents()`. They are the same array, so they cannot
 * disagree.
 *
 * ── HOW TO USE ──────────────────────────────────────────────────────────────
 *
 *   // a LIST — route it through the shared filter
 *   const { data } = await applyLocalEventFilter(
 *     supabaseAdmin.from('events').select('...')
 *   );
 *
 *   // a COUNT
 *   const { local, international } = await getLiveEventCounts();
 */
import { supabaseAdmin } from '@/lib/supabase';
import { getInternationalEvents, InternationalEvent } from '@/lib/international-events';

export type EventScope = 'local' | 'international';

export interface LiveEventCounts {
  local: number;
  international: number;
  /**
   * THE INTERNATIONAL LIST — the very list `international` counts.
   *
   * The homepage hero shows a number; the homepage also renders the
   * international section. If those were two different fetches they could be
   * two different lists. They are one array.
   */
  internationalEvents: InternationalEvent[];
}

/** The ISO instant "now" — the boundary for "has not already ended". */
export function nowIso(): string {
  return new Date().toISOString();
}

/** Today in the site's own calendar (Bahrain is a fixed UTC+03:00). */
export function todayIso(): string {
  return new Date().toISOString().split('T')[0];
}

/**
 * THE LOCAL EVENT FILTER — one definition, used by the counter AND by every
 * listing that shows local events, so the two cannot drift apart.
 */
export function applyLocalEventFilter<T extends any>(query: T): T {
  return (query as any)
    .eq('status', 'published')
    .eq('is_hidden', false)
    .eq('country', 'Bahrain')
    .gt('end_at', nowIso());
}

/** How many local events there are right now. */
export async function countLocalEvents(): Promise<number> {
  const { count, error } = await applyLocalEventFilter(
    supabaseAdmin.from('events').select('id', { count: 'exact', head: true })
  );
  if (error) {
    console.error('Error counting local events:', error.message);
    return 0;
  }
  return count || 0;
}

/**
 * THE INTERNATIONAL LIST AND ITS COUNT — from ONE code path.
 *
 * The list is what the /international page renders. The count is that list's
 * length. They cannot disagree, because they are the same array.
 */
export async function getInternationalEventsWithCount(): Promise<{
  events: InternationalEvent[];
  count: number;
}> {
  const events = await getInternationalEvents();
  return { events, count: events.length };
}

/** How many international events there are right now. */
export async function countInternationalEvents(): Promise<number> {
  const { count } = await getInternationalEventsWithCount();
  return count;
}

/**
 * BOTH COUNTS — the homepage hero and the regional page both need them.
 */
export async function getLiveEventCounts(): Promise<LiveEventCounts> {
  const [local, { events, count }] = await Promise.all([
    countLocalEvents(),
    getInternationalEventsWithCount(),
  ]);
  return { local, international: count, internationalEvents: events };
}
