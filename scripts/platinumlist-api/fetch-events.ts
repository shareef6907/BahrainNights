import dotenv from 'dotenv';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

// Get directory of current file for proper path resolution
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load environment variables from project root (handles running from any directory)
dotenv.config({ path: resolve(__dirname, '../../.env.local') });
dotenv.config({ path: resolve(__dirname, '../../.env') });

import { createClient } from '@supabase/supabase-js';
import type { PlatinumlistEvent, DbEvent } from './types.js';
import {
  generateAffiliateUrl,
  generateSlug,
  cleanDescription,
  log,
  isBahrainEvent,
  extractVenueFromImageUrl,
  detectCountry,
  extractCity,
} from './utils.js';
import { fetchPlatinumlistFeed } from './feed.js';
import { resolveSlugForUpsert, classifyEvent, releaseStaleSourceUrl } from './shared.js';
import { uploadEventFlyer } from './s3-flyer.js';
import { mapWithConcurrency, FLYER_UPLOAD_CONCURRENCY } from './bounded-map.js';

// Initialize Supabase client
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Missing Supabase credentials. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
}

const supabase = createClient(supabaseUrl, supabaseKey);

/**
 * Convert Unix timestamp to ISO date string in event's timezone
 * Uses the event's timezone (defaults to Asia/Bahrain for Bahrain events)
 */
function unixToDate(timestamp: number, timezone: string = 'Asia/Bahrain'): string {
  const date = new Date(timestamp * 1000);
  // Format as YYYY-MM-DD in the event's timezone
  return date.toLocaleDateString('en-CA', { timeZone: timezone });
}

/**
 * Convert Unix timestamp to time string (HH:MM) in event's timezone
 * IMPORTANT: Must use event's timezone, not server timezone (Vercel runs in UTC)
 */
function unixToTime(timestamp: number, timezone: string = 'Asia/Bahrain'): string {
  const date = new Date(timestamp * 1000);
  // Format as HH:MM in the event's timezone
  return date.toLocaleTimeString('en-GB', { 
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false 
  });
}

/**
 * Detect category from event name/description
 */
/*
 * THE CATEGORY.
 *
 * The shared mapper, so every adapter classifies an event the same way.
 * There is NO fallback: an unmapped event is UNCATEGORISED, never a guess.
 */
function detectCategory(name: string, description: string): string | null {
  return classifyEvent(name, description).category;
}

/**
 * Transform Platinumlist event to database format
 */
async function transformEvent(event: PlatinumlistEvent): Promise<DbEvent> {
  const price = event.price?.data?.price;
  const currency = event.price?.data?.currency || 'BHD';

  // Parse price - API returns -1 for "contact for price" or sold out
  // DB stores price as STRING, format: "From X BHD" or null
  const priceString = price > 0 ? `${price}` : null;

  // Extract venue name - try multiple methods
  let venueName: string | null = null;

  // Method 1: Extract from event name pattern "at [Venue]"
  const nameMatch = event.name.match(/at\s+(.+)$/i);
  if (nameMatch) {
    venueName = nameMatch[1].trim();
  }

  // Method 2: Extract from image URL if not found in name
  // Image URLs contain venue info in format: {event}_{date}_{venue}_{id}-size.ext
  if (!venueName) {
    const imageUrl = event.image_full?.src || event.image_big?.src;
    venueName = extractVenueFromImageUrl(imageUrl, event.id);
  }

  // Detect country and city
  const countryConfig = detectCountry(event);
  const country = countryConfig?.name || 'Bahrain';
  const city = countryConfig ? extractCity(event.name, countryConfig) : null;

  // Use event's timezone from API, fallback to country-based timezone
  const timezone = event.timezone || countryConfig?.timezone || 'Asia/Bahrain';

  const startDate = unixToDate(event.start, timezone);
  const startTime = unixToTime(event.start, timezone);

  /*
   * THE FLYER GOES INTO BAHRAIN NIGHTS' OWN S3 BUCKET.
   *
   * The row used to carry the source's own CDN URL - a hot link to
   * somebody else's server, which can 404, can be slow, and disappears
   * with their CDN.
   *
   * The uploader writes to the same place and in the same shape the
   * site's existing uploaded posters use:
   *
   *     processed/scraped-events/platinumlist/<YYYY-MM>/<slug>-<hash>.<ext>
   *
   * If the upload fails, the SOURCE URL is kept rather than nothing - a
   * remote image beats no image, and the next sync tries again.
   */
  const sourceFlyer = event.image_full?.src || event.image_big?.src || null;
  const uploadedFlyer = await uploadEventFlyer(
    sourceFlyer,
    generateSlug(event.name, event.id),
    'platinumlist'
  );
  const flyerUrl = uploadedFlyer || sourceFlyer;

  return {
    title: event.name,
    slug: generateSlug(event.name, event.id),
    description: cleanDescription(event.description),
    description_ar: null,
    category: detectCategory(event.name, event.description || ''),
    tags: null,
    venue_name: venueName,
    date: startDate,  // Required NOT NULL column
    time: startTime,
    start_date: startDate,
    end_date: unixToDate(event.end, timezone),
    start_time: startTime,
    end_time: unixToTime(event.end, timezone),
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
     * `end_at` is a NOT NULL column, and this script did not write it
     * at all - so every insert failed with:
     *
     *     null value in column "end_at" of relation "events"
     *     violates not-null constraint
     *
     * which is why 44 Bahrain events never reached the site.
     */
    starts_at: event.start ? new Date(event.start * 1000).toISOString() : null,
    end_at: event.end ? new Date(event.end * 1000).toISOString() : null,
    price: priceString,
    price_currency: currency,
    featured_image: flyerUrl,
    cover_url: flyerUrl,
    booking_url: event.url,
    affiliate_url: generateAffiliateUrl(event.url),
    source_name: 'platinumlist',
    source_url: event.url,
    source_event_id: String(event.id),
    status: 'published',
    is_featured: false,
    is_active: true,
    country: country,
    city: city,
  };
}

/**
 * Fetch all events from Platinumlist API
 */
async function fetchAllEvents(): Promise<PlatinumlistEvent[]> {
  // The feed is shared across all three sync phases -- it is fetched once per
  // run and filtered per phase, instead of being walked three times over.
  const feed = await fetchPlatinumlistFeed();

  // Filter for Bahrain events that are not sold out and are not pure attractions
  const bahrainEvents = feed.filter(e => {
    // Must be from Bahrain
    if (!isBahrainEvent(e)) return false;

    // Skip attractions (they go to attractions table)
    if (e.is_attraction) return false;

    // Must have tickets available (on sale)
    if (e.status === 'sold out') return false;

    return true;
  });

  log(`Found ${bahrainEvents.length} Bahrain events (filtered from ${feed.length})`);
  return bahrainEvents;
}

/**
 * Upsert events to database
 */
async function upsertEvents(events: DbEvent[]): Promise<{ inserted: number; updated: number; errors: number }> {
  const stats = { inserted: 0, updated: 0, errors: 0 };

  for (const event of events) {
    try {
      // Check if event exists by source_event_id (Platinumlist ID)
      /*
       * FIND THE ROW, BY THE SOURCE'S OWN ID.
       *
       * The lookup used to require `source_name = 'platinumlist'`. But a row
       * that the bahrain.com scraper ALSO found carries the MERGED source
       * name:
       *
       *     source_name = 'platinumlist+bahrain_calendar'
       *
       * So the lookup missed it, the script tried to INSERT a second row
       * for the same event, and the insert failed on a unique constraint:
       *
       *     duplicate key value violates unique constraint "events_slug_key"
       *     duplicate key value violates unique constraint "events_source_url_unique"
       *
       * The source_event_id is the natural key - it is Platinumlist's own
       * id for the event, and no other row can have it. So it is looked up
       * on its own, and a merged row is UPDATED rather than duplicated.
       */
      const { data: existing } = await supabase
        .from('events')
        .select('id,slug,source_name')
        .eq('source_event_id', event.source_event_id)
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
       * insert is the path that collides. Releasing only on the update
       * path left every INSERT failing on a recycled URL.
       */
      await releaseStaleSourceUrl(
        supabase,
        event.source_url,
        existing?.id ?? null,
        new Date().toISOString().slice(0, 10)
      );



      if (existing) {
        // KEEP THE ORIGINAL SLUG.
        //
        // A slug is part of the row's identity in the URL space. Platinumlist
        // renames listings -- a subtitle changes, an event is re-worded -- and
        // when it does, a freshly generated slug no longer matches the stored
        // one. Writing it over the stored slug breaks the URL that Google has
        // already indexed, turning it into a 404 that keeps earning
        // impressions.
        //
        // This is the same rule the API routes already follow (see
        // `resolveSlugForUpsert` in src/lib/slug.ts). It matters most HERE:
        // this script is what the 4-hourly `platinumlist-sync.yml` workflow
        // runs, so a rename upstream would break an indexed URL within four
        // hours.
        //
        // The one case where the slug MUST change is when the stored one is
        // unusable -- a bare id ("108813") or a slug with no words in it (the
        // old "--108813" shape produced by fully non-Latin titles). Those are
        // worth nothing as they stand, so they are regenerated.
        const slugToWrite = resolveSlugForUpsert(existing.slug, event.slug);

        // Update existing event
        const { error } = await supabase
          .from('events')
          .update({
            ...event,
            slug: slugToWrite,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existing.id);

        if (error) {
          log(`Error updating event "${event.title}": ${error.message}`, 'error');
          stats.errors++;
        } else {
          stats.updated++;
        }
      } else {
        // Insert new event
        const { error } = await supabase
          .from('events')
          .insert({
            ...event,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });

        if (error) {
          log(`Error inserting event "${event.title}": ${error.message}`, 'error');
          stats.errors++;
        } else {
          stats.inserted++;
        }
      }
    } catch (error) {
      log(`Exception for event "${event.title}": ${error}`, 'error');
      stats.errors++;
    }
  }

  return stats;
}

/**
 * Retain past events.
 *
 * These rows used to be hard-deleted once their end_date passed. Every one of
 * them had a page Google had already indexed, so deleting the row turned an
 * indexed page into a 404 that kept earning impressions and clicks - a steady,
 * self-inflicted leak.
 *
 * They are now simply left in place: the event page keeps resolving (200) and
 * its existing ranking is preserved, while the public listings already filter
 * on start_date/end_date so a finished event never appears in the feeds.
 *
 * Nothing is deleted or hidden here on purpose.
 */
async function cleanupPastEvents(): Promise<number> {
  const today = new Date().toISOString().split('T')[0];

  const { count, error } = await supabase
    .from('events')
    .select('id', { count: 'exact', head: true })
    .eq('source_name', 'platinumlist')
    .lt('end_date', today);

  if (error) {
    log(`Error counting past events: ${error.message}`, 'error');
    return 0;
  }

  return count || 0;
}

/**
 * Main function to fetch and sync events
 */
export async function fetchEvents(): Promise<void> {
  log('🎫 Starting Platinumlist Events Sync', 'info');
  console.log('='.repeat(50));

  try {
    // Step 1: Fetch all events from API
    log('Fetching events from Platinumlist API...', 'info');
    const apiEvents = await fetchAllEvents();
    log(`Fetched ${apiEvents.length} Bahrain events from API`, 'success');

    if (apiEvents.length === 0) {
      log('No Bahrain events found from API.', 'warn');
    } else {
      // Step 2: Transform events
      log('Transforming events...', 'info');
      /*
       * THE TRANSFORMS RUN A FEW AT A TIME.
       *
       * The transform uploads the flyer to our own S3 bucket, so it does
       * two network round trips per event. Running them all at once
       * opened 615 simultaneous downloads AND 615 simultaneous PUTs on
       * the international sync, swamped the connection pool, and every
       * one of them timed out:
       *
       *     [flyer] the upload failed for ...: TimeoutError
       *
       * 485 of them, in the same few milliseconds. And because the
       * uploader falls back to the source url on failure, the sync still
       * reported success - with every flyer still hot linked.
       *
       * A small worker pool keeps the pool healthy and each request
       * gets the connection to itself.
       */
      const dbEvents = await mapWithConcurrency(
        apiEvents,
        FLYER_UPLOAD_CONCURRENCY,
        transformEvent
      );
      log(`Transformed ${dbEvents.length} events`, 'success');

      // Step 3: Upsert to database
      log('Upserting events to database...', 'info');
      const stats = await upsertEvents(dbEvents);
      log(`Inserted: ${stats.inserted}, Updated: ${stats.updated}, Errors: ${stats.errors}`, 'success');
    }

    // Step 4: Cleanup past events
    log('Cleaning up past events...', 'info');
    const cleaned = await cleanupPastEvents();
    log(`Retained ${cleaned} past events (kept so their URLs stay live)`, 'success');

    // Summary
    console.log('='.repeat(50));
    log('🎉 Events sync completed!', 'success');

  } catch (error) {
    log(`Fatal error during events sync: ${error}`, 'error');
    throw error;
  }
}

// Run if executed directly
// Use fileURLToPath to handle URL encoding in paths with spaces
const isMainModule = fileURLToPath(import.meta.url) === process.argv[1];
if (isMainModule) {
  fetchEvents()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
