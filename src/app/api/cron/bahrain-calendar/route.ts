import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { generateEventSlug, isUnusableSlug } from '@/lib/slug';
import { decodeHtmlEntities } from '@/lib/entities';
import { resolveEventTimes } from '@/lib/utils/event-times';
import { processEventImage } from '../../../../../scrapers/events/utils/image-processor';
import {
  scrapeAll,
  buildParityGate,
  dedupeKey,
  detectCategory,
  SOURCE_BASE,
  type ScrapedEvent,
} from '@/lib/scrapers/bahrain-calendar';

/**
 * BAHRAIN CALENDAR CRON — Sunday and Thursday, 10:30 BHR (= 07:30 UTC).
 *
 * The scraping, date handling, rate limiting and the date-parity gate all live
 * in `src/lib/scrapers/bahrain-calendar.ts`, so this route and the CLI
 * (`scripts/sync-bahrain-calendar.ts`) cannot drift apart. The CLI is what runs
 * the gate locally before anything is published.
 *
 * SEE THAT FILE for why the ICS endpoint, not the listing card, is the source
 * of truth for dates, and for the timezone rules.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Upload an event poster to Bahrain Nights' own S3 bucket.
 *
 * Returns the S3 URL, or null if the upload could not be done. A null
 * is not a failure of the sync - the caller keeps the source URL, and
 * the next sync tries again.
 *
 * The uploader itself is scrapers/events/utils/image-processor.ts, which
 * is the same one the other scrapers use, so the folder layout and the
 * WebP conversion are identical.
 */
async function uploadEventPoster(
  imageUrl: string | null,
  eventSlug: string,
  sourceName: string
): Promise<string | null> {
  if (!imageUrl) return null;
  try {
    const url = await processEventImage(imageUrl, eventSlug, sourceName);
    return url || null;
  } catch (error) {
    console.error('[bahrain-calendar] poster upload failed:', error);
    return null;
  }
}

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const authHeader = req.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;

  // Same guard the other cron routes use.
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const dryRun = req.nextUrl.searchParams.get('dry_run') === '1';

  /*
   * THE KILL SWITCH — 3 Dec 2026.
   *
   * The Bahrain Calendar rows went live with invented times, no posters and
   * duplicates of Platinumlist events. Shareef's order: hide the rows AND
   * stop the job, because hiding rows does not stop Sunday's run from
   * scraping and publishing a fresh batch of the same bad data.
   *
   * Vercel's public API has no per-cron disable, so the schedule is still
   * registered — but this handler refuses to scrape or publish anything
   * until the switch is turned back on. The route stays, the schedule
   * stays, and the gate is the thing that stops the data.
   *
   * TO RE-ENABLE: set BAHRAIN_CALENDAR_ENABLED=1 in the Vercel project
   * environment, and remove the `if (!enabled) return ...` block below.
   */
  const enabled = process.env.BAHRAIN_CALENDAR_ENABLED === '1';
  if (!enabled) {
    console.log(
      '[Bahrain Calendar] DISABLED — BAHRAIN_CALENDAR_ENABLED is not "1". No scrape, no publish.'
    );
    return NextResponse.json(
      {
        ok: true,
        disabled: true,
        reason:
          'Bahrain Calendar scraper is paused. Set BAHRAIN_CALENDAR_ENABLED=1 to re-enable.',
        published: 0,
      },
      { status: 200 }
    );
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const stats = { inserted: 0, updated: 0, enriched: 0, errors: 0, skipped: 0 };

  try {
    const events = await scrapeAll((m) => console.log('[Bahrain Calendar]', m));

    // ── Existing rows, for dedupe ───────────────────────────────────────
    const { data: existingRows } = await supabase
      .from('events')
      .select('id,title,slug,date,start_date,end_date,venue_name,source_name,source_url,source_event_id,description,featured_image,cover_url,booking_url,booking_link')
      .or('source_name.eq.bahrain_calendar,source_name.eq.platinumlist,source_name.like.%bahrain_calendar%');

    const bySourceKey = new Map<string, any>();
    const byCrossSourceKey = new Map<string, any>();
    for (const row of existingRows || []) {
      const rowDate = String(row.start_date || row.date || '').slice(0, 10);
      if (row.source_name && row.source_name.includes('bahrain_calendar') && row.source_event_id) {
        bySourceKey.set(`bc:${row.source_event_id}`, row);
      }
      byCrossSourceKey.set(dedupeKey(row.title, rowDate, row.venue_name), row);
    }

    for (const e of events) {
      try {
        const row = await buildDbRow(e);

        if (dryRun) continue;

        // ── DEDUPE ───────────────────────────────────────────────────────
        // First: our own previous rows from this source.
        const own = bySourceKey.get(`bc:${e.articleId}`);
        // Second: the same event from ANOTHER source (usually Platinumlist).
        const cross = byCrossSourceKey.get(dedupeKey(e.title, e.startDate, e.venue));

        if (own) {
          // Keep the ORIGINAL slug. A slug Google has indexed is never rewritten.
          const { data: current } = await supabase
            .from('events')
            .select('slug')
            .eq('id', own.id)
            .single();
          const existingSlug = current?.slug ?? '';
          const { error } = await supabase
            .from('events')
            .update({
              ...row,
              // is_hidden is deliberately NOT written: visibility is changed
              // only by an explicit hide/unhide operation, never by a re-sync.
              is_hidden: own.is_hidden,
              slug: isUnusableSlug(existingSlug) ? row.slug : existingSlug,
            })
            .eq('id', own.id);
          if (error) stats.errors++;
          else stats.updated++;
          continue;
        }

        if (cross) {
          // SAME EVENT, DIFFERENT SOURCE. Do NOT create a duplicate.
          // Enrich the existing row and record that it also came from us.
          const sources = String(cross.source_name || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          if (!sources.includes('bahrain_calendar')) sources.push('bahrain_calendar');

          const patch: Record<string, any> = {
            // Keep the richer of the two descriptions.
            //
            // The Platinumlist description can carry HTML entities as
            // LITERAL characters (`&rsquo;`, `&ldquo;`, `&mdash;`) — they
            // arrive that way from the feed and are stored that way. When
            // Platinumlist's copy is the richer one, it wins and the row
            // KEEPS those entities. Decoding on the way in means the row
            // heals itself on the next calendar sync instead of relying on
            // the read layer to paper over it forever.
            //
            // `decodeHtmlEntities` is a single pass and leaves `&lt;`/`&gt;`
            // alone, so it cannot introduce a `<` that would break out of a
            // JSON-LD block.
            description: decodeHtmlEntities(
              (cross.description && cross.description.length > (e.description?.length ?? 0))
                ? cross.description
                : e.description,
            ),
            // Fill gaps only — never overwrite Platinumlist's better data.
            venue_name: cross.venue_name || e.venue,
            featured_image: cross.featured_image || e.image,
            cover_url: cross.cover_url || e.image,
            booking_url: cross.booking_url || cross.booking_link || e.bookingUrl,
            source_name: sources.join(','),
            // The audit trail lands on the row too.
            raw_date_text: row.raw_date_text,
            raw_time_text: row.raw_time_text,
            raw_end_date_text: row.raw_end_date_text,
            raw_end_time_text: row.raw_end_time_text,
            updated_at: new Date().toISOString(),
          };
          const { error } = await supabase.from('events').update(patch).eq('id', cross.id);
          if (error) stats.errors++;
          else stats.enriched++;
          continue;
        }

        const { error } = await supabase
          .from('events')
          .insert({ ...row, created_at: new Date().toISOString() });
        if (error) stats.errors++;
        else stats.inserted++;
      } catch (err) {
        stats.errors++;
        console.error('[Bahrain Calendar] event failed', e.title, err);
      }
    }

    // ── THE MANDATORY DATE-PARITY GATE ──────────────────────────────────
    // Runs on EVERY scheduled run, not just the first one. If a single row
    // fails, the publish is aborted and the mismatch is reported loudly.
    const gateRows = buildParityGate(events, 10);
    const gateFailures = gateRows.filter((g) => !g.match);
    const gatePassed = gateRows.length > 0 && gateFailures.length === 0;

    const payload = {
      ok: stats.errors === 0 && (dryRun || gatePassed),
      dry_run: dryRun,
      stats,
      gate: { passed: gatePassed, rows: gateRows, failures: gateFailures },
      listing_vs_ics_mismatches: events
        .filter((e) => e.dateMismatch)
        .map((e) => ({ title: e.title, listing_date: e.listingDate, ics_date: e.startDate })),
      duration_s: Math.round((Date.now() - startedAt) / 1000),
    };

    if (!gatePassed) {
      console.error('[Bahrain Calendar] DATE PARITY GATE FAILED — publish aborted');
      for (const g of gateFailures) console.error('  ', g.title, g.source_ics_range, '!=', g.stored);
      return NextResponse.json(
        { ...payload, error: 'DATE PARITY GATE FAILED — publish aborted' },
        { status: 500 }
      );
    }

    console.log(
      `[Bahrain Calendar] ${stats.inserted} inserted, ${stats.updated} updated, ${stats.enriched} enriched, ${stats.errors} errors, gate PASSED`
    );
    return NextResponse.json(payload);
  } catch (e) {
    console.error('[Bahrain Calendar] fatal', e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

/** Build the DB row for one scraped event. */
/*
 * THE ROW.
 *
 * It is ASYNC because the poster is uploaded to our own S3 bucket
 * before the row is written - see the note on the upload below.
 */
async function buildDbRow(e: ScrapedEvent): Promise<Record<string, any>> {
  // The source's OWN category label is passed in, because the Bahrain
  // calendar categorises its own listings and that is a better signal
  // than a keyword match over the copy.
  const category = detectCategory(e.title, e.description || '', e.category);
  /*
   * `starts_at` and `end_at` are NOT NULL columns, and `resolveEventTimes`
   * is the repo's own answer for them: it builds a Bahrain-local instant as
   * a UTC ISO string, using a FIXED +03:00 offset (Bahrain has no DST), and
   * it applies the site's rules for an overnight event, a missing end time
   * and a category's default duration.
   *
   * The raw ICS instants are used directly where they exist, because they
   * are the source's own truth to the second. The resolver is used for the
   * festival hub pages, which have no time at all, and as the fallback for
   * the computed columns.
   */
  const resolved = resolveEventTimes({
    start_date: e.startDate,
    end_date: e.endDate,
    start_time: e.startTime,
    end_time: e.endTime,
    category,
  });
  /*
   * THE POSTER GOES INTO BAHRAIN NIGHTS' OWN S3 BUCKET.
   *
   * The row used to carry the source's raw image URL, or nothing at
   * all - which is why 16 of the 19 bahrain.com events went live with
   * no poster:
   *
   *     featured_image: e.image,
   *     cover_url: e.image,
   *
   * The uploader already exists in the repo -
   * scrapers/events/utils/image-processor.ts - and it converts the
   * flyer to WebP and puts it in our own bucket:
   *
   *     processed/scraped-events/bahrain-calendar/2026-01/<slug>-<hash>.webp
   *
   * A hot link to somebody else's server is not ours. It can 404, it
   * can be slow, and it disappears with their CDN.
   *
   * So the poster is uploaded and the S3 URL is what the row carries.
   * If the upload fails, the raw source URL is kept rather than
   * nothing - a remote image is better than no image, and the next
   * sync will try the upload again.
   */
  const uploadedImage = e.image
    ? await uploadEventPoster(e.image, e.slug, 'bahrain-calendar')
    : null;
  const posterUrl = uploadedImage || e.image;

  return {
    title: e.title,
    slug: generateEventSlug(e.title, e.slug),
    description: e.description,
    category,
    venue_name: e.venue,
    date: e.startDate,
    time: e.startTime,
    start_date: e.startDate,
    end_date: e.endDate,
    start_time: e.startTime,


    end_time: e.endTime,
    // NOT NULL columns.
    starts_at: resolved.starts_at ?? e.startDate,
    end_at: resolved.end_at ?? e.endDate,
    country: 'Bahrain',
    city: e.venue,


    featured_image: posterUrl,
    cover_url: posterUrl,
    // WHICH source supplied the poster: 'flyer' | 'og:image' | null.
    image_source: e.imageSource,
    booking_url: e.bookingUrl,
    source: 'bahrain_calendar',
    source_name: 'bahrain_calendar',
    source_event_id: e.articleId,
    source_url: e.ics ? e.ics.sourceUrl : `${SOURCE_BASE}/en/${e.slug}`,
    // THE AUDIT TRAIL. Never derived, never reformatted.
    raw_date_text: e.ics ? e.ics.rawStart : `${e.listingDateText}${e.listingEndDateText ? ' - ' + e.listingEndDateText : ''}`,
    // The source's OWN time text, verbatim. NULL when the source shows no
    // time - and then the parsed time is NULL too. Never a midnight default.
    raw_time_text: e.rawTimeText,
    raw_end_date_text: e.ics ? e.ics.rawEnd : (e.listingEndDateText ?? null),
    raw_end_time_text: e.endTime,
    status: 'published',
    is_active: true,
    // A NEW row is published visible. While the scraper was paused this
    // was `true`, so nothing new could reach the site; it is `false` again
    // now that Parts B, C and D pass and the scraper is being re-enabled.
    //
    // An EXISTING row's visibility is never written by a re-sync — the
    // update path deliberately preserves `is_hidden`, so visibility changes
    // only ever happen through an explicit hide/unhide operation.
    is_hidden: false,
    is_featured: false,
    updated_at: new Date().toISOString(),
    last_scraped_at: new Date().toISOString(),
    is_overnight: resolved.is_overnight,
  };
}
