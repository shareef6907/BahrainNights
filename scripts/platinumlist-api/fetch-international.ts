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
  isInternationalEvent,
  detectCountry,
  extractCity,
  extractVenueFromImageUrl,
  getInternationalCountries,
} from './utils.js';
import { fetchPlatinumlistFeed } from './feed.js';
import { classifyEvent, releaseStaleSourceUrl } from './shared.js';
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
 * Uses the event's timezone to ensure correct date display
 */
function unixToDate(timestamp: number, timezone: string = 'Asia/Dubai'): string {
  const date = new Date(timestamp * 1000);
  // Format as YYYY-MM-DD in the event's timezone
  return date.toLocaleDateString('en-CA', { timeZone: timezone });
}

/**
 * Convert Unix timestamp to time string (HH:MM) in event's timezone
 * IMPORTANT: Must use event's timezone, not server timezone (Vercel runs in UTC)
 */
function unixToTime(timestamp: number, timezone: string = 'Asia/Dubai'): string {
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
  const currency = event.price?.data?.currency || 'AED';

  // Parse price - API returns -1 for "contact for price" or sold out
  const priceString = price > 0 ? `${price}` : null;

  // Extract venue name
  let venueName: string | null = null;

  // Method 1: Extract from event name pattern "at [Venue]"
  const nameMatch = event.name.match(/at\s+(.+)$/i);
  if (nameMatch) {
    venueName = nameMatch[1].trim();
  }

  // Method 2: Extract from image URL
  if (!venueName) {
    const imageUrl = event.image_full?.src || event.image_big?.src;
    venueName = extractVenueFromImageUrl(imageUrl, event.id);
  }

  // Detect country and city
  const countryConfig = detectCountry(event);
  const country = countryConfig?.name || 'UAE';
  const city = countryConfig ? extractCity(event.name, countryConfig) : null;
  
  // Use the event's timezone from API, fallback to country timezone, or default to Dubai
  const timezone = event.timezone || countryConfig?.timezone || 'Asia/Dubai';

  const startDate = unixToDate(event.start, timezone);
  const startTime = unixToTime(event.start, timezone);

  /*
   * THE FLYER GOES INTO BAHRAIN NIGHTS' OWN S3 BUCKET.
   *
   * The row used to carry the source's own CDN URL - a hot link to
   * somebody else's server. The uploader writes to the same place and
   * in the same shape the site's existing uploaded posters use.
   *
   * If the upload fails, the SOURCE URL is kept rather than nothing.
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
    date: startDate,
    time: startTime,
    start_date: startDate,
    end_date: unixToDate(event.end, timezone),
    start_time: startTime,
    end_time: unixToTime(event.end, timezone),
    /*
     * THE REAL INSTANTS.
     *
     * The same fix as fetch-events.ts: the timestamps are written
     * DIRECTLY from the source's own instants, never reconstructed from
     * the split date/time pair.
     *
     * `end_at` is a NOT NULL column and this script did not write it,
     * so every international insert failed the same way.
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
 * Fetch all international events from Platinumlist API
 * International events are events from UAE, Saudi Arabia, Qatar, Egypt, Türkiye, UK
 */
async function fetchAllInternationalEvents(): Promise<PlatinumlistEvent[]> {
  // The feed is shared across all three sync phases -- it is fetched once per
  // run and filtered per phase, instead of being walked three times over.
  const feed = await fetchPlatinumlistFeed();

  // Filter for international events (not Bahrain) that are not sold out and not attractions
  const internationalEvents = feed.filter(e => {
    // Must be from an international country (not Bahrain)
    if (!isInternationalEvent(e)) return false;

    // Skip attractions (they go to attractions table)
    if (e.is_attraction) return false;

    // Must have tickets available
    if (e.status === 'sold out') return false;

    return true;
  });

  log(`Found ${internationalEvents.length} international events (filtered from ${feed.length})`);
  return internationalEvents;
}

/**
 * Upsert events to database
 */
async function upsertEvents(events: DbEvent[]): Promise<{ inserted: number; updated: number; errors: number }> {
  const stats = { inserted: 0, updated: 0, errors: 0 };

  for (const event of events) {
    try {
      // Check if event exists by source_event_id
      const { data: existing } = await supabase
        .from('events')
        .select('id')
        /*
         * FIND THE ROW, BY THE SOURCE'S OWN ID.
         *
         * The lookup used to require `source_name = 'platinumlist'`, which
         * misses a row that another scraper ALSO found - those carry the
         * merged source name:
         *
         *     source_name = 'platinumlist+bahrain_calendar'
         *
         * The source_event_id is the natural key - it is Platinumlist's own
         * id for the event, and no other row can have it. So it is looked up
         * on its own, and a merged row is UPDATED rather than duplicated.
         */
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
        // Update existing event.
        // Keep the ORIGINAL slug: Platinumlist occasionally renames a title, and
        // rewriting the slug would break a URL Google has already indexed.
        // The redirect map is keyed on source_event_id -> current slug, so a
        // stable slug means an indexed URL never stops resolving.
        const { data: current } = await supabase
          .from('events')
          .select('slug')
          .eq('id', existing.id)
          .single();

        // Keep the ORIGINAL slug: Platinumlist occasionally renames a title, and
        // rewriting the slug would break a URL Google has already indexed.
        // The redirect map is keyed on source_event_id -> current slug, so a
        // stable slug means an indexed URL never stops resolving.
        //
        // EXCEPT when the stored slug is unusable -- a bare id, or a slug with
        // no words in it (the old "--108813" shape, produced when the title was
        // written in a script we could not transliterate). Those are repaired
        // from the current title, and the old URL is kept alive by a redirect.
        const storedSlug = current?.slug || '';
        const slugIsUnusable =
          !storedSlug ||
          /^-+/.test(storedSlug) ||
          /^\d+$/.test(storedSlug);

        const { error } = await supabase
          .from('events')
          .update({
            ...event,
            slug: slugIsUnusable ? event.slug : storedSlug,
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
 * Retain past international events.
 *
 * These rows used to be hard-deleted once their end_date passed. Every one of
 * them had a page Google had already indexed, so deleting the row turned an
 * indexed page into a 404 that kept earning impressions and clicks — a steady,
 * self-inflicted leak (802 such URLs were live 404s at the time of the fix,
 * taking ~19.7k impressions over 365 days).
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
    .neq('country', 'Bahrain')
    .lt('end_date', today);

  if (error) {
    log(`Error counting past international events: ${error.message}`, 'error');
    return 0;
  }

  return count || 0;
}

/**
 * Main function to fetch and sync international events
 */
export async function fetchInternationalEvents(): Promise<void> {
  log('🌍 Starting Platinumlist International Events Sync', 'info');
  console.log('='.repeat(50));
  console.log(`Supported countries: ${getInternationalCountries().join(', ')}`);

  try {
    // Step 1: Fetch all international events from API
    log('Fetching international events from Platinumlist API...', 'info');
    const apiEvents = await fetchAllInternationalEvents();
    log(`Fetched ${apiEvents.length} international events from API`, 'success');

    if (apiEvents.length === 0) {
      log('No international events found from API.', 'warn');
    } else {
      // Log breakdown by country
      const countryBreakdown: Record<string, number> = {};
      apiEvents.forEach(e => {
        const country = detectCountry(e)?.name || 'Unknown';
        countryBreakdown[country] = (countryBreakdown[country] || 0) + 1;
      });
      console.log('Events by country:');
      Object.entries(countryBreakdown).forEach(([country, count]) => {
        console.log(`  - ${country}: ${count}`);
      });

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

    // Step 4: Retain past events (deleting them broke indexed URLs)
    log('Retaining past international events...', 'info');
    const retained = await cleanupPastEvents();
    log(`Retained ${retained} past international events (kept so their URLs stay live)`, 'success');

    // Summary
    console.log('='.repeat(50));
    log('🎉 International events sync completed!', 'success');

  } catch (error) {
    log(`Fatal error during international events sync: ${error}`, 'error');
    throw error;
  }
}

// Run if executed directly
const isMainModule = fileURLToPath(import.meta.url) === process.argv[1];
if (isMainModule) {
  fetchInternationalEvents()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
