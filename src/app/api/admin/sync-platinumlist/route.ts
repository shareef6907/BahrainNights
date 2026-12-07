import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import { verifyToken } from '@/lib/auth';
import { generateEventSlug, isUnusableSlug } from '@/lib/slug';
import { resolveEventTimes } from '@/lib/utils/event-times';
import {
  assessRecurrence,
  deriveRecurrenceRule,
  MAX_UNCONFIRMED_RANGE_DAYS,
  daysBetween,
} from '@/lib/events/recurrence';
import { classifyEvent } from '@/lib/events/category';
import { parseSourceTime, sanitiseVenue } from '@/lib/events/field-sanitiser';

export const dynamic = 'force-dynamic';
export const maxDuration = 300; // 5 minutes for sync

// Platinumlist API Configuration
const PLATINUMLIST_API_BASE = 'https://api.platinumlist.net/v/7';
const PLATINUMLIST_API_KEY = 'd4787139-72b0-468c-a691-42deea0e8400';
const AFFILIATE_REF = 'yjg3yzi';

interface PlatinumlistEvent {
  id: number;
  name: string;
  description: string;
  start: number;
  end: number;
  timezone: string;
  image_big?: { src: string };
  image_full?: { src: string };
  url: string;
  status: string;
  is_attraction: boolean;
  price?: { data?: { price: number; currency: string } };
}

/**
 * Convert Unix timestamp to ISO date string in event's timezone
 */
function unixToDate(timestamp: number, timezone: string = 'Asia/Bahrain'): string {
  const date = new Date(timestamp * 1000);
  return date.toLocaleDateString('en-CA', { timeZone: timezone });
}

/**
 * Convert Unix timestamp to time string (HH:MM) in event's timezone
 */
function unixToTime(timestamp: number, timezone: string = 'Asia/Bahrain'): string {
  const date = new Date(timestamp * 1000);
  return date.toLocaleTimeString('en-GB', { 
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false 
  });
}

// Delegates to the shared helper so a non-Latin title (e.g. Cyrillic) still
// produces a readable slug instead of an empty one like `--108813`.
function generateSlug(title: string, id: number | string): string {
  return generateEventSlug(title, id, 'bahrain');
}

function generateAffiliateUrl(originalUrl: string): string {
  const encodedUrl = encodeURIComponent(originalUrl);
  return `https://platinumlist.net/aff/?ref=${AFFILIATE_REF}&link=${encodedUrl}`;
}

function cleanDescription(desc: string | null | undefined): string | null {
  if (!desc) return null;
  let cleaned = desc.replace(/<[^>]*>/g, '');
  cleaned = cleaned
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  return cleaned || null;
}

/*
 * THE CATEGORY.
 *
 * The old version was a loose keyword match with a fallback:
 *
 *   if (text.includes('concert') || text.includes('music') || ...) return 'concerts';
 *   ...
 *   return 'events';
 *
 * So a brunch, a steak night and a horse race were all tagged Concerts,
 * because the copy mentioned "live" or "night" somewhere.
 *
 * The mapper now lives in src/lib/events/category.ts, the most specific
 * pattern wins, and there is NO fallback: an unmapped event is
 * UNCATEGORISED, never a guess.
 */
function detectCategory(name: string, description: string): string | null {
  return classifyEvent(name, description).category;
}

function isBahrainEvent(event: PlatinumlistEvent): boolean {
  const url = event.url?.toLowerCase() || '';
  return url.includes('manama.platinumlist.net') || url.includes('bahrain.platinumlist.net');
}

/*
 * THE VENUE.
 *
 * The old version took everything after the word "at" in the title:
 *
 *   "National Bash in Bahrain"       -> "National Bash in Bahrain"
 *   "Belle - Your Wednesday, Curated" -> "Belle - Your Wednesday, Curated"
 *
 * Both are event names or taglines, not places. The venue field is now
 * either a real venue or it is empty. See
 * src/lib/events/field-sanitiser.ts.
 */
function extractVenueFromName(name: string): string | null {
  const nameMatch = name.match(/at\s+(.+)$/i);
  return sanitiseVenue(nameMatch ? nameMatch[1] : null);
}

interface PlatinumlistResponse {
  data: PlatinumlistEvent[];
  meta?: {
    pagination?: {
      total?: number;
      count?: number;
      per_page?: number;
      current_page?: number;
      total_pages?: number;
    };
  };
}

async function fetchFromPlatinumlist(endpoint: string): Promise<PlatinumlistResponse | null> {
  const url = `${PLATINUMLIST_API_BASE}${endpoint}&scope=affiliate.show.events&include=price`;
  try {
    const response = await fetch(url, {
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Api-Key': PLATINUMLIST_API_KEY,
        'price_scope': 'price',
      },
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  try {
    // Verify admin authentication
    const cookieStore = await cookies();
    const token = cookieStore.get('auth_token')?.value;
    
    // Also check for API key in header for programmatic access
    const apiKey = request.headers.get('x-api-key');
    const validApiKey = process.env.ADMIN_API_KEY;
    
    if (!token && (!apiKey || apiKey !== validApiKey)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    
    if (token) {
      const user = await verifyToken(token);
      if (!user || user.role !== 'admin') {
        return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
      }
    }

    // Initialize Supabase
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json({ error: 'Missing Supabase credentials' }, { status: 500 });
    }
    const supabase = createClient(supabaseUrl, supabaseKey);

    const stats = { fetched: 0, inserted: 0, updated: 0, errors: 0 };
    const allEvents: PlatinumlistEvent[] = [];
    let pagesFetched = 0;
    let totalEventsInFeed = 0;
    let newestEventStart = 0;

    // Fetch all pages of events.
    //
    // The Platinumlist API returns events OLDEST-FIRST by default, so the newest
    // (and therefore all future) events sit at the END of the feed. The previous
    // cap of 30 pages at 50 per page stopped at event 1500 of 1631 and never
    // requested the tail - which is why future events were missing from the
    // listings while the API itself was serving them fine.
    //
    // Two changes fix it:
    //  1. `sort=-start` makes the API return the NEWEST events first, so the
    //     pages we do fetch are the ones that matter. Verified against the live
    //     API: page 1 at per_page=100 is 100% future events.
    //  2. Paging runs until the API reports the last page (via its own
    //     pagination metadata) rather than to a fixed cap, so the sync cannot
    //     silently fall behind if the feed grows again.
    let page = 1;
    const perPage = 100;
    const MAX_PAGES = 200; // safety net against a runaway loop
    let hasMore = true;
    let totalPages: number | null = null;

    while (hasMore && page <= MAX_PAGES) {
      const response = await fetchFromPlatinumlist(
        `/events?page=${page}&per_page=${perPage}&sort=-start`
      );
      if (!response?.data?.length) {
        hasMore = false;
        break;
      }

      // Filter for Bahrain events only
      const bahrainEvents = response.data.filter(e => 
        isBahrainEvent(e) && !e.is_attraction && e.status !== 'sold out'
      );
      
      allEvents.push(...bahrainEvents);
      totalEventsInFeed += response.data.length;

      // Track the newest event seen in the feed so a future truncation is
      // visible in the logs instead of silently dropping upcoming events.
      for (const e of response.data) {
        if (typeof e.start === 'number' && e.start > newestEventStart) {
          newestEventStart = e.start;
        }
      }

      const pagination = response.meta?.pagination;
      if (typeof pagination?.total_pages === 'number') {
        totalPages = pagination.total_pages;
      }
      pagesFetched = page;

      // Stop when we have read the last page. Fall back to the short-page
      // heuristic if the API omits its pagination metadata.
      hasMore = totalPages !== null ? page < totalPages : response.data.length === perPage;
      page++;

      // Rate limiting
      await new Promise(r => setTimeout(r, 300));
    }

    if (hasMore) {
      console.warn(
        `Platinumlist sync hit the MAX_PAGES safety cap (${MAX_PAGES} pages). ` +
        `The feed may be larger than expected - increase MAX_PAGES if this is legitimate.`
      );
    }

    stats.fetched = allEvents.length;
    console.log(
      `Platinumlist sync: fetched ${pagesFetched} page(s) of ${totalPages ?? 'unknown'} in the feed, ` +
      `${totalEventsInFeed} events in feed, ` +
      `${allEvents.length} Bahrain events matched. Newest event in feed: ${
        newestEventStart ? new Date(newestEventStart * 1000).toISOString() : 'unknown'
      }`
    );

    // Upsert events
    for (const event of allEvents) {
      try {
        const timezone = event.timezone || 'Asia/Bahrain';
        const startDate = unixToDate(event.start, timezone);
        const startTime = unixToTime(event.start, timezone);
        const price = event.price?.data?.price;
        const currency = event.price?.data?.currency || 'BHD';

        /*
         * THE INSTANTS, STRAIGHT FROM THE SOURCE.
         *
         * `event.start` and `event.end` are UNIX seconds. They ARE the
         * instants - writing them directly is exact, and it is the only way
         * to avoid the overnight bug.
         */
        const startsAtIso = event.start
          ? new Date(event.start * 1000).toISOString()
          : null;
        const endAtIso = event.end ? new Date(event.end * 1000).toISOString() : null;

        /*
         * The overnight flag is derived from the resolved instants, so it
         * agrees with the backfill and with the card. The shared resolver
         * is the single source of truth for the rule.
         */
        const endDate = unixToDate(event.end, timezone);
        const category = detectCategory(event.name, event.description || '');

        /*
         * THE RECURRENCE.
         *
         * A weekly venue night was being written as ONE row spanning
         * months, because the source's start/end are the SEASON bounds
         * for a recurring listing. The row then matched every date in
         * the range, so it rendered on /today and /this-weekend every
         * single day, forever.
         *
         * The rule comes from what the SOURCE STATES, and it is never
         * invented. When the source states no pattern and the range is
         * over 14 days, the row is QUARANTINED: it stays in the database,
         * unpublished, with the reason recorded, for a human to confirm.
         *
         * An invented recurrence is the same failure as an invented event.
         */
        const assessment = assessRecurrence({
          startDate,
          endDate,
          sourceText: event.description || event.name,
          time: startTime,
        });

        const isQuarantined = assessment.state === 'long_range';
        const isRecurring = assessment.state === 'confirmed' && !!assessment.rule;

        const resolved = resolveEventTimes({
          start_date: startDate,
          end_date: endDate,
          start_time: startTime,
          end_time: unixToTime(event.end, timezone),
          category: category || '',
        });
        const isOvernight = resolved.is_overnight;

        const dbEvent = {
          title: event.name,
          slug: generateSlug(event.name, event.id),
          description: cleanDescription(event.description),
          /*
           * THE CATEGORY, OR UNCATEGORISED.
           *
           * `category` is null when the source does not say what the
           * event is. It is never defaulted to 'concerts' or 'events'.
           */
          category: category,
          venue_name: extractVenueFromName(event.name),
          date: startDate,
          time: startTime,
          start_date: startDate,
          /*
           * THE END DATE.
           *
           * For a CONFIRMED recurrence the range is the rule's window,
           * and the occurrences are computed from the rule. For a
           * QUARANTINED row the range is kept, because a human needs to
           * see it to confirm it.
           */
          end_date: endDate,
          start_time: startTime,
          end_time: unixToTime(event.end, timezone),
          /*
           * THE RECURRENCE RULE.
           *
           * `recurrence_pattern` holds the rule, `recurrence_days` the
           * ISO days it runs on. `is_recurring` is true only for a rule
           * we actually derived from the source.
           */
          is_recurring: isRecurring,
          recurrence_pattern: assessment.rule
            ? JSON.stringify({
                frequency: assessment.rule.frequency,
                interval: assessment.rule.interval,
                byDay: assessment.rule.byDay,
                dtstart: assessment.rule.dtstart,
                until: assessment.rule.until,
                time: assessment.rule.time,
              })
            : null,
          // `recurrence_days` is a POSTGRES ARRAY column, so it takes
          // ['5'] and not '5'. Writing a string raises 22P02.
          recurrence_days:
            assessment.rule && assessment.rule.byDay.length
              ? assessment.rule.byDay.map((d) => String(d))
              : null,
          price: price && price > 0 ? `${price}` : null,
          price_currency: currency,
          featured_image: event.image_full?.src || event.image_big?.src || null,
          cover_url: event.image_full?.src || event.image_big?.src || null,
          booking_url: event.url,
          affiliate_url: generateAffiliateUrl(event.url),
          source_name: 'platinumlist',
          source_url: event.url,
          source_event_id: String(event.id),
          /*
           * THE STATUS.
           *
           * A QUARANTINED row is UNPUBLISHED. It stays in the database so
           * a human can see it and confirm it, but it does not render on
           * any page, and in particular it does not render on a recency
           * page.
           */
          status: isQuarantined ? 'draft' : 'published',
          rejection_reason: isQuarantined ? assessment.reason : null,
          is_featured: false,
          is_active: !isQuarantined,
          is_hidden: isQuarantined,
          country: 'Bahrain',
          /*
           * THE REAL INSTANTS.
           *
           * Platinumlist gives `event.start` and `event.end` as UNIX
           * timestamps. The date/time split above THROWS THAT PRECISION
           * AWAY, and re-splitting a pair into a date and a time is what
           * produced the overnight bug: a party from 20:00 Friday to 02:30
           * Saturday became start_date=Friday, end_date=Saturday, and a
           * date-granular filter then kept it until 23:59 on Saturday.
           *
           * So the timestamps are written DIRECTLY, from the source's own
           * instants, and never reconstructed from the split pair.
           *
           * `is_overnight` is computed by the shared resolver so the card
           * does not print a two-day range for a one-night event.
           */
          starts_at: startsAtIso,
          end_at: endAtIso,
          is_overnight: isOvernight,
          updated_at: new Date().toISOString(),
        };

        // Check if exists
        const { data: existing } = await supabase
          .from('events')
          .select('id,slug')
          .eq('source_name', 'platinumlist')
          .eq('source_event_id', String(event.id))
          .single();

        if (existing) {
          // KEEP THE ORIGINAL SLUG. A slug is part of the row's identity in
          // the URL space: if Google has indexed /events/<slug> and the
          // upstream title changes (a rename, a language switch, a re-worded
          // listing), regenerating the slug breaks that indexed URL and turns
          // it into a 404 that keeps earning impressions.
          //
          // The one case where the slug must change is when the existing one
          // is unusable — a bare id, or a slug with no words in it (the old
          // "-<id>" shape produced by fully non-Latin titles). Those get
          // regenerated from the current title.
          const existingSlug = existing.slug || '';
          const slugIsUnusable = isUnusableSlug(existingSlug);

          const updatePayload = slugIsUnusable
            ? dbEvent
            : { ...dbEvent, slug: existingSlug };

          const { error } = await supabase
            .from('events')
            .update(updatePayload)
            .eq('id', existing.id);
          if (error) stats.errors++;
          else stats.updated++;
        } else {
          const { error } = await supabase
            .from('events')
            .insert({ ...dbEvent, created_at: new Date().toISOString() });
          if (error) stats.errors++;
          else stats.inserted++;
        }
      } catch {
        stats.errors++;
      }
    }

    return NextResponse.json({
      success: true,
      stats,
      message: `Synced ${stats.fetched} events: ${stats.inserted} inserted, ${stats.updated} updated, ${stats.errors} errors`,
    });
  } catch (error) {
    console.error('Sync error:', error);
    return NextResponse.json({ error: 'Sync failed', details: String(error) }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({
    message: 'Platinumlist Sync API',
    usage: 'POST to trigger sync (requires admin auth)',
  });
}
