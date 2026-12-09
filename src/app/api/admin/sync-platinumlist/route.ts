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
import { processEventImage } from '../../../../../scrapers/events/utils/image-processor';
import { releaseStaleSourceUrl } from '@/lib/events/release-stale-source-url';
import { decodeHtmlEntities } from '@/lib/entities';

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

/**
 * Clean and decode the description.
 *
 * THE SAME DECODER AS THE IMPORTER AND THE READ LAYER.
 *
 * This used to be a third private copy of the entity decoder, and it had
 * the same defect as the importer's: it decoded six entities and left the
 * typographic set (`&rsquo;`, `&ldquo;`, `&mdash;`, `&eacute;`) alone, so
 * the rows it wrote were the dirty rows the read layer then had to clean
 * up. One decoder now — `src/lib/entities.ts` — used by the importer, this
 * admin sync, and every read path.
 *
 * Note what it does NOT decode: `&lt;` and `&gt;`. This route's output
 * lands in the `description` column, which is rendered into JSON-LD via
 * `JSON.stringify(...)` inside `dangerouslySetInnerHTML` — and
 * `JSON.stringify` does not escape `<`. A decoded `<` there can close the
 * script block. The decoder refuses those code points.
 */
function cleanDescription(desc: string | null | undefined): string | null {
  if (!desc) return null;
  // Remove HTML tags
  let cleaned = desc.replace(/<[^>]*>/g, '');
  // Decode HTML entities (single pass)
  cleaned = decodeHtmlEntities(cleaned);
  // Clean up whitespace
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

/**
 * Fetch from the Platinumlist API.
 *
 * THE 404 IS REPORTED DISTINCTLY.
 *
 * A null return means "the API did not give us an event". That covers
 * two different things, and the caller has to be able to tell them
 * apart:
 *
 *     HTTP 404  the event is GONE - deleted or cancelled
 *     HTTP 403  the event EXISTS, our affiliate account cannot see it
 *
 * So a 404 returns the marker `{ notFound: true }` rather than null,
 * and a 403 returns null - the same as any other unusable answer.
 * Without that distinction a caller cannot tell a cancelled event from
 * an event it is simply not allowed to read, and would deactivate live,
 * sellable events.
 */
async function fetchFromPlatinumlist(
  endpoint: string
): Promise<PlatinumlistResponse | { notFound: true } | null> {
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
    if (response.status === 404) return { notFound: true };
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Deactivate the Platinumlist events that were CANCELLED.
 *
 * A cancelled event is DELETED from the Platinumlist API - the API has
 * no "cancelled" status, only "on sale", "approved" and "sold out" -
 * so the only signal that an event is cancelled is that it is gone
 * from the feed AND the API confirms it with a 404.
 *
 * The sync used to update what was in the feed and insert what was
 * new, but never deactivate what had gone. The result was that "Max
 * Amini live in Bahrain" stayed published on the site with its old
 * date, and the booking link took the visitor to a page that said the
 * event was taken down.
 *
 * The attractions sync has always done this. The events sync did not.
 *
 * ABSENCE ALONE IS NOT ENOUGH.
 * ------------------------------
 * A row that is not in the feed is not necessarily cancelled. The API
 * answers two different things for a row that is missing:
 *
 *     HTTP 404  "Event not found"     DELETED or CANCELLED
 *     HTTP 403  "You have no access"   EXISTS, and is ON SALE - our
 *                                      affiliate account cannot see
 *                                      it. "Friday - Cielo Oriental
 *                                      Night" is one of these: a live
 *                                      Bahrain weekly night, marked
 *                                      Exclusive on Platinumlist.
 *
 * Measured on the live API, 24 upcoming rows were missing from the
 * feed: 4 were 404, 19 were 403 and 1 was simply missing from a feed
 * page. Deactivating on absence alone would have taken 19 live,
 * sellable events off the site.
 *
 * So every candidate is CONFIRMED against the API before it is
 * touched, and only a 404 deactivates it.
 *
 * ONLY THE UPCOMING ONES.
 * -----------------------
 * A finished event is left exactly as it is. It keeps its page,
 * because Google has indexed it, and hiding it turns an indexed URL
 * into a 404 that keeps earning impressions and clicks. This is the
 * same rule the events sync already applies to past events - see
 * cleanupPastEvents in scripts/platinumlist-api/fetch-events.ts.
 */
async function deactivateCancelledEvents(
  supabase: any,
  sourceIdsInFeed: string[]
): Promise<number> {
  if (sourceIdsInFeed.length === 0) return 0;

  const { data: candidates, error } = await supabase
    .from('events')
    .select('id, source_event_id, start_date, end_date')
    .eq('source_name', 'platinumlist')
    .eq('is_active', true);

  if (error) {
    console.error('Error fetching events to deactivate:', error.message);
    return 0;
  }

  const today = new Date().toISOString().slice(0, 10);

  // The rows that are missing from the feed AND still upcoming.
  const missing = (candidates || []).filter((e: any) => {
    if (sourceIdsInFeed.includes(String(e.source_event_id))) return false;
    const endsOn = e.end_date || e.start_date;
    if (!endsOn || endsOn < today) return false;
    return true;
  });

  if (missing.length === 0) return 0;

  // CONFIRM each one against the API. Only a 404 is a cancellation.
  const idsToDeactivate: string[] = [];
  for (const e of missing) {
    const res = await fetchFromPlatinumlist(
      `/events/${e.source_event_id}`
    );

    // A 404 - the event is gone, deleted or cancelled. This is the
    // ONLY thing that deactivates a row.
    if (res && 'notFound' in res) {
      idsToDeactivate.push(e.id);
      continue;
    }

    // Anything else - it exists, or we could not tell. Either way it is
    // not proof of a cancellation, so the row is left alone.
  }

  if (idsToDeactivate.length === 0) return 0;

  const { error: updateError } = await supabase
    .from('events')
    .update({
      is_active: false,
      status: 'draft',
      is_hidden: true,
      rejection_reason:
        'Cancelled or removed by the organiser - no longer in the Platinumlist feed.',
      updated_at: new Date().toISOString(),
    })
    .in('id', idsToDeactivate);

  if (updateError) {
    console.error('Error deactivating cancelled events:', updateError.message);
    return 0;
  }

  return idsToDeactivate.length;
}

/**
 * Upload an event flyer to Bahrain Nights' own S3 bucket.
 *
 * 999 platinumlist rows hot-linked to cdn.platinumlist.net. A hot link
 * to somebody else's CDN is not ours: it can be slow, it can 404, and
 * it disappears with their infrastructure.
 *
 * The uploader already exists in the repo -
 * scrapers/events/utils/image-processor.ts - and it converts the flyer
 * to WebP and puts it in our own bucket:
 *
 *     processed/scraped-events/platinumlist/2026-01/<slug>-<hash>.webp
 *
 * Returns the S3 URL, or null if the upload could not be done. A null
 * is not a failure of the sync - the caller keeps the source URL, and
 * the next sync tries again.
 */
async function uploadEventFlyer(
  imageUrl: string | null,
  eventSlug: string,
  sourceName: string
): Promise<string | null> {
  if (!imageUrl) return null;
  try {
    const url = await processEventImage(imageUrl, eventSlug, sourceName);
    return url || null;
  } catch (error) {
    console.error('[platinumlist] flyer upload failed:', error);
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

    const stats = { fetched: 0, inserted: 0, updated: 0, deactivated: 0, errors: 0 };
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
    // The source_event_id of every event in the feed. A row whose id is
    // NOT in here has left the feed.
    const sourceIdsInFeed: string[] = [];

    while (hasMore && page <= MAX_PAGES) {
      const response = await fetchFromPlatinumlist(
        `/events?page=${page}&per_page=${perPage}&sort=-start`
      );
      // The feed page. A 404 here would mean the feed itself is gone,
      // which is not a per-event answer, so it ends the walk.
      if (!response || 'notFound' in response || !response.data?.length) {
        hasMore = false;
        break;
      }

      // Filter for Bahrain events only
      const bahrainEvents = response.data.filter(e => 
        isBahrainEvent(e) && !e.is_attraction && e.status !== 'sold out'
      );
      
      allEvents.push(...bahrainEvents);
      totalEventsInFeed += response.data.length;

      // Record what this page holds, for the deactivation step.
      for (const e of response.data) {
        if (typeof e.start === 'number' && e.start > newestEventStart) {
          newestEventStart = e.start;
        }
        sourceIdsInFeed.push(String(e.id));
      }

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

        /*
         * THE FLYER, UPLOADED TO OUR OWN S3.
         *
         * The source's flyer is downloaded, converted to WebP and put in
         * Bahrain Nights' own bucket before the row is written, so the
         * row carries an S3 URL rather than a hot link to somebody
         * else's CDN.
         */
        const sourceFlyer = event.image_full?.src || event.image_big?.src || null;
        const eventSlug = generateSlug(event.name, event.id);
        const uploadedFlyer = sourceFlyer
          ? await uploadEventFlyer(sourceFlyer, eventSlug, 'platinumlist')
          : null;
        const flyerUrl = uploadedFlyer || sourceFlyer;

        const dbEvent = {
          title: event.name,
          slug: eventSlug,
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
          /*
           * THE FLYER GOES INTO BAHRAIN NIGHTS' OWN S3 BUCKET.
           *
           * The row used to carry the source's own CDN URL, which is a
           * hot link to somebody else's server. 999 platinumlist rows
           * did. A hot link can be slow, it can 404, and it disappears
           * with their CDN.
           *
           * The uploader already exists in the repo -
           * scrapers/events/utils/image-processor.ts - and it converts
           * the flyer to WebP and puts it in our own bucket:
           *
           *     processed/scraped-events/platinumlist/2026-01/<slug>-<hash>.webp
           *
           * If the upload fails, the source URL is kept rather than
           * nothing - a remote image beats no image, and the next sync
           * tries again.
           */
          featured_image: flyerUrl,
          cover_url: flyerUrl,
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
        /*
         * FIND THE ROW, BY THE SOURCE'S OWN ID.
         *
         * The lookup used to require `source_name = 'platinumlist'`. But a
         * row that the bahrain.com scraper ALSO found carries the MERGED
         * source name:
         *
         *     source_name = 'platinumlist+bahrain_calendar'
         *
         * So the lookup missed it, the route tried to INSERT a second row
         * for the same event, and the insert failed on a unique constraint.
         *
         * The source_event_id is the natural key - it is Platinumlist's own
         * id for the event, and no other row can have it. So it is looked
         * up on its own, and a merged row is UPDATED rather than
         * duplicated.
         */
        const { data: existing } = await supabase
          .from('events')
          .select('id,slug,source_name')
          .eq('source_event_id', String(event.id))
          .not('source_name', 'is', null)
          .limit(1)
          .maybeSingle();

        /*
         * RELEASE THE URL, IF THE SOURCE GAVE IT TO SOMEBODY ELSE.
         *
         * Platinumlist points an old listing's URL at the NEW event when it
         * renames one, so a URL can already belong to a DIFFERENT
         * source_event_id than the one we are writing. The write then fails
         * on a unique constraint and the event never reaches the site.
         *
         * THE URL BELONGS TO THE EVENT THAT OWNS IT UPSTREAM.
         *
         *   - if the other row has FINISHED, its URL is cleared. It keeps
         *     its page - it is hidden and inactive - but it no longer claims
         *     a URL that belongs to somebody else.
         *   - if the other row is still UPCOMING, it is left alone and the
         *     conflict is reported. Two live events cannot share one URL,
         *     and which of them the organiser means is not ours to guess.
         *
         * IT RUNS BEFORE BOTH THE UPDATE AND THE INSERT.
         *
         * The conflict is with a row that has a DIFFERENT source_event_id,
         * so the row we are writing may not exist yet at all - and then the
         * insert is the path that collides.
         */
        await releaseStaleSourceUrl(
          supabase,
          dbEvent.source_url,
          existing?.id ?? null,
          new Date().toISOString().slice(0, 10)
        );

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

    /*
     * DEACTIVATE WHAT LEFT THE FEED.
     *
     * A cancelled event is deleted from the Platinumlist API, so its
     * absence from the feed is the only signal that it is cancelled.
     * Without this step it stayed published on the site with its old
     * date, and the booking link went to a dead page.
     */
    const deactivated = await deactivateCancelledEvents(
      supabase,
      sourceIdsInFeed
    );
    stats.deactivated = deactivated;

    return NextResponse.json({
      success: true,
      stats,
      message: `Synced ${stats.fetched} events: ${stats.inserted} inserted, ${stats.updated} updated, ${deactivated} deactivated, ${stats.errors} errors`,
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
