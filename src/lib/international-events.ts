/**
 * Shared international event data layer.
 *
 * ONE dataset — all counts (country chips, city chips, category chips, dropdown)
 * are derived from the same filtered+post-processed list.
 *
 * Beat the 1,000-row ceiling: fetch in batches of 1,000 using .range()
 * and concatenate until a batch returns fewer than 1,000 rows.
 */

import { supabaseAdmin } from '@/lib/supabase';
import { endAtAfterNow } from '@/lib/utils/event-filter';
import { decodeEventRows } from '@/lib/entities';

// ─── Shared COUNTRY_CONFIG ────────────────────────────────────────────────────
const COUNTRY_CONFIG: Record<string, { flag: string; code: string }> = {
  'UAE': { flag: '🇦🇪', code: 'uae' },
  'United Arab Emirates': { flag: '🇦🇪', code: 'uae' },
  'Saudi Arabia': { flag: '🇸🇦', code: 'saudi-arabia' },
  'Qatar': { flag: '🇶🇦', code: 'qatar' },
  'Kuwait': { flag: '🇰🇼', code: 'kuwait' },
  'Oman': { flag: '🇴🇲', code: 'oman' },
  'Jordan': { flag: '🇯🇴', code: 'jordan' },
  'Lebanon': { flag: '🇱🇧', code: 'lebanon' },
  'Türkiye': { flag: '🇹🇷', code: 'turkiye' },
  'Turkey': { flag: '🇹🇷', code: 'turkiye' },
  'Cyprus': { flag: '🇨🇾', code: 'cyprus' },
  'Egypt': { flag: '🇪🇬', code: 'egypt' },
  'Morocco': { flag: '🇲🇦', code: 'morocco' },
  'South Africa': { flag: '🇿🇦', code: 'south-africa' },
  'Nigeria': { flag: '🇳🇬', code: 'nigeria' },
  'UK': { flag: '🇬🇧', code: 'uk' },
  'United Kingdom': { flag: '🇬🇧', code: 'uk' },
  'Germany': { flag: '🇩🇪', code: 'germany' },
  'France': { flag: '🇫🇷', code: 'france' },
  'Spain': { flag: '🇪🇸', code: 'spain' },
  'Italy': { flag: '🇮🇹', code: 'italy' },
  'Greece': { flag: '🇬🇷', code: 'greece' },
  'India': { flag: '🇮🇳', code: 'india' },
  'Pakistan': { flag: '🇵🇰', code: 'pakistan' },
  'Singapore': { flag: '🇸🇬', code: 'singapore' },
  'Malaysia': { flag: '🇲🇾', code: 'malaysia' },
  'Thailand': { flag: '🇹🇭', code: 'thailand' },
  'Indonesia': { flag: '🇮🇩', code: 'indonesia' },
  'Philippines': { flag: '🇵🇭', code: 'philippines' },
  'USA': { flag: '🇺🇸', code: 'usa' },
  'United States': { flag: '🇺🇸', code: 'usa' },
};

// ─── Shared event type ────────────────────────────────────────────────────────
export interface InternationalEvent {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  category: string;
  venue_name: string | null;
  date: string;
  time: string | null;
  start_date: string | null;
  start_time: string | null;
  end_date: string | null;
  end_time: string | null;
  featured_image: string | null;
  cover_url: string | null;
  affiliate_url: string | null;
  country: string;
  city: string | null;
}

// ─── Shared country-summary type (lightweight, for dropdown) ─────────────────
export interface InternationalCountrySummary {
  code: string;   // URL slug, e.g. 'uae'
  name: string;   // display name, e.g. 'UAE'
  flag: string;
  count: number;
}

// ─── Lightweight row type for dropdown select ──────────────────────────────────
// Only the columns needed for filtering + counting — no full event rows.
type LightEventRow = {
  country: string;
  start_date: string | null;
  end_date: string | null;
  date: string | null; // 'date' is used as fallback when start_date is null
};

// ─── Shared filter constants ───────────────────────────────────────────────────
const SELECT_FULL = `
  id,
  title,
  slug,
  description,
  category,
  venue_name,
  date,
  time,
  start_date,
  start_time,
  end_date,
  end_time,
  featured_image,
  cover_url,
  affiliate_url,
  country,
  city,
  is_featured
` as const;

// ─── Shared smart display-date sort ─────────────────────────────────────────────
/**
 * THE SORT KEY MUST NEVER BE NULL.
 *
 * `getDisplayDate` returns `e.start_date || e.date`, and a row with
 * neither is `null`. `null.localeCompare(...)` is a TypeError, and a
 * TypeError in a sort comparator is a hard crash of the whole list.
 *
 * Today's data has no such row - the rows with both dates null were
 * counted at ZERO across all 1,625 event rows - but the rows with
 * `start_date` null and `date` present are real, and the type says
 * `start_date: string | null`, so the null is IN THE CONTRACT.
 *
 * So the key is `''` for a row with no date at all, which sorts it
 * first, and the row is still rendered - it is not dropped. A row with
 * no date is a bad row; it is not a reason to blank the page.
 */
function sortByDisplayDate(events: InternationalEvent[], today: string): InternationalEvent[] {
  return [...events].sort((a, b) => {
    const getDisplayDate = (e: InternationalEvent): string => {
      const start = e.start_date || e.date;
      const end = e.end_date;
      if (start && start >= today) return start;
      if (end && end >= today) return end;
      return start || '';
    };
    return getDisplayDate(a).localeCompare(getDisplayDate(b));
  });
}

// ─── Shared filter query builder ───────────────────────────────────────────────
// ONE filter rule — all callers use this, no duplication.
// Accepts any Supabase select string so callers can optimize column count.
function buildInternationalEventsQuery(
  supabase: typeof supabaseAdmin,
  today: string,
  select: string,
  countryFilter?: { eq: string },
) {
  let query = supabase
    .from('events')
    .select(select)
    .eq('status', 'published')
    .eq('is_active', true)
    .or(`start_date.gte.${today},date.gte.${today}`)
    /*
     * THE END INSTANT.
     *
     * The date filter above keeps an event whose start date is today even
     * when it finished hours ago. "Arabian Tale at TODA in Dubai" had
     * start_date = 2026-11-28 and end_at = 13:00 Bahrain, and it was on
     * /international at 13:30.
     *
     * The same predicate every other surface uses: end_at > now().
     */
    .gt('end_at', endAtAfterNow())
    .order('start_date', { ascending: true, nullsFirst: false });

  if (countryFilter) {
    return query.eq('country', countryFilter.eq);
  }
  return query.neq('country', 'Bahrain');
}

// ─── Shared post-filter: 6-month window ─────────────────────────────────────
// ONE filter function — called by every code path that filters by date range.
// Accepts any event-like object with start_date/date fields.
function applyPostFilter<T extends { start_date: string | null; date: string | null }>(
  events: T[],
  sixMonthsAgoStr: string,
): T[] {
  return events.filter(event => {
    const startDate = (event.start_date || event.date) ?? '';
    return startDate >= sixMonthsAgoStr;
  });
}

// ─── Core batch-fetch function ────────────────────────────────────────────────
async function fetchInternationalEventsCore(
  today: string,
  countryFilter?: { eq: string },
): Promise<InternationalEvent[]> {
  const BATCH_SIZE = 1000;
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
  const sixMonthsAgoStr = sixMonthsAgo.toISOString().split('T')[0];

  let allRows: InternationalEvent[] = [];
  let from = 0;

  while (true) {
    // ONE query builder — same filter as getInternationalCountrySummaries
    let query = buildInternationalEventsQuery(supabaseAdmin, today, SELECT_FULL, countryFilter);
    query = query.range(from, from + BATCH_SIZE - 1);
    const { data, error } = await query;

    if (error) {
      console.error('Error fetching international events:', error);
      break;
    }

    if (!data || data.length === 0) break;

    // ONE filter function — same 6-month rule as getInternationalCountrySummaries
    const filtered = applyPostFilter(data as unknown as InternationalEvent[], sixMonthsAgoStr);
    allRows = allRows.concat(filtered);

    if (data.length < BATCH_SIZE) break;
    from += BATCH_SIZE;
  }

  // Final smart sort across all batches
  //
  // The rows are decoded HERE, once, after the batches are concatenated —
  // so every consumer of this module (/regional, /international, the
  // homepage) gets decoded text without each one having to remember.
  return sortByDisplayDate(decodeEventRows(allRows), today);
}

// ─── Public API: full events, optional country filter ────────────────────────
export async function getInternationalEvents(opts: {
  country?: string; // database country name, e.g. 'UAE'
} = {}): Promise<InternationalEvent[]> {
  const today = new Date().toISOString().split('T')[0];

  try {
    if (opts.country) {
      return await fetchInternationalEventsCore(today, { eq: opts.country });
    }
    return await fetchInternationalEventsCore(today);
  } catch (e) {
    console.error('Error in getInternationalEvents (may be build time):', e);
    return [];
  }
}

// ─── Public API: lightweight country summaries for dropdown ──────────────────
// Select only the columns the filter needs — keep homepage light.
const SELECT_LIGHT = 'country,start_date,end_date,date,status,is_active' as const;

// Module-level cache for the country summary counts (see the function below).
let cachedCountrySummaries: {
  value: InternationalCountrySummary[];
  cachedAt: number;
} | null = null;

export async function getInternationalCountrySummaries(): Promise<InternationalCountrySummary[]> {
  const today = new Date().toISOString().split('T')[0];

  // The counts are derived by reading every matching international event
  // (538 rows at the time of writing). That query is a sequential scan and
  // costs ~500 ms, which lands directly on the homepage's server render.
  // The numbers only need to be roughly right, and they change slowly, so
  // they are cached in the module for 10 minutes. On a warm serverless
  // instance this removes the query from most regenerations.
  const CACHE_TTL_MS = 10 * 60 * 1000;
  if (
    cachedCountrySummaries &&
    Date.now() - cachedCountrySummaries.cachedAt < CACHE_TTL_MS
  ) {
    return cachedCountrySummaries.value;
  }

  const BATCH_SIZE = 1000;
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
  const sixMonthsAgoStr = sixMonthsAgo.toISOString().split('T')[0];

  let allRows: LightEventRow[] = [];
  let from = 0;

  while (true) {
    // ONE filter query — same builder as fetchInternationalEventsCore
    let query = buildInternationalEventsQuery(supabaseAdmin, today, SELECT_LIGHT);
    const { data, error } = await query.range(from, from + BATCH_SIZE - 1);

    if (error) {
      console.error('Error fetching international country summaries:', error);
      break;
    }

    if (!data || data.length === 0) break;

    // ONE filter function — same 6-month rule as fetchInternationalEventsCore
    const filtered = applyPostFilter(data as unknown as LightEventRow[], sixMonthsAgoStr);

    allRows = allRows.concat(filtered);

    if (data.length < BATCH_SIZE) break;
    from += BATCH_SIZE;
  }

  // Count per country
  const counts: Record<string, number> = {};
  for (const row of allRows) {
    if (row.country) {
      counts[row.country] = (counts[row.country] || 0) + 1;
    }
  }

  const summaries = Object.entries(counts)
    .map(([countryName, count]) => {
      const config = COUNTRY_CONFIG[countryName] || {
        flag: '🌍',
        code: countryName.toLowerCase().replace(/\s+/g, '-'),
      };
      return {
        code: config.code,
        name: countryName,
        flag: config.flag,
        count,
      };
    })
    .sort((a, b) => b.count - a.count); // descending by count

  cachedCountrySummaries = { value: summaries, cachedAt: Date.now() };
  return summaries;
}
