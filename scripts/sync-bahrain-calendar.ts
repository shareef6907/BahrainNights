/**
 * The Bahrain Calendar scraper, runnable from a terminal.
 *
 *   npx tsx scripts/sync-bahrain-calendar.ts --dry-run    # scrape + gate, publish NOTHING
 *   npx tsx scripts/sync-bahrain-calendar.ts              # scrape + gate + publish
 *
 * THE DATE-PARITY GATE RUNS FIRST, ALWAYS. If a single row fails it, this
 * script exits non-zero and inserts NOTHING. That is the brief's requirement:
 * "All 10 must match exactly. If even one does not, ABORT the publish, insert
 * nothing, and report the mismatch to Shareef."
 *
 * The scheduled run (Vercel cron, Sunday + Thursday 10:30 BHR) uses the same
 * core module and the same gate, so the two cannot drift apart.
 */
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { generateEventSlug, isUnusableSlug } from '../src/lib/slug.js';
import { resolveEventTimes } from '../src/lib/utils/event-times.js';
import {
  scrapeAll,
  buildParityGate,
  dedupeKey,
  detectCategory,
  SOURCE_BASE,
  type ScrapedEvent,
} from '../src/lib/scrapers/bahrain-calendar.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load env from the project root, and from the ops checkout if the worktree
// has no .env.local of its own.
dotenv.config({ path: resolve(__dirname, '../.env.local') });
dotenv.config({ path: resolve(__dirname, '../.env') });
if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
  dotenv.config({ path: '/Users/shareefali/clawd/BahrainNights/.env.local' });
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}
const supabase = createClient(supabaseUrl, supabaseKey, {
  db: { schema: 'public' },
  auth: { persistSession: false },
});

const dryRun = process.argv.includes('--dry-run');

/*
 * THE KILL SWITCH — 3 Dec 2026.
 *
 * The Bahrain Calendar rows went live with invented times, no posters and
 * duplicates of Platinumlist events. They are hidden, and this switch stops
 * the scraper from publishing anything more until the data is right.
 *
 * A manual run must not be able to publish either, so the CLI honours the
 * same environment flag as the cron route. `--force` overrides it, and it is
 * deliberately loud.
 */
const force = process.argv.includes('--force');
const enabled = process.env.BAHRAIN_CALENDAR_ENABLED === '1';
if (!enabled && !force) {
  console.log(
    'Bahrain Calendar scraper is PAUSED (BAHRAIN_CALENDAR_ENABLED is not "1").\n' +
      'Nothing was scraped and nothing was published.\n' +
      'To re-enable: BAHRAIN_CALENDAR_ENABLED=1, or pass --force for a one-off manual run.'
  );
  process.exit(0);
}

function buildDbRow(e: ScrapedEvent): Record<string, any> {
  // The source's OWN category label is passed in, because the Bahrain
  // calendar categorises its own listings and that is a better signal
  // than a keyword match over the copy.
  const category = detectCategory(e.title, e.description || '', e.category);
  // `starts_at` and `end_at` are NOT NULL. `resolveEventTimes` is the repo's
  // own answer: a Bahrain-local instant as a UTC ISO string, with a FIXED
  // +03:00 offset (Bahrain has no DST), plus the site's own rules for an
  // overnight event, a missing end time, and a category's default duration.
  const resolved = resolveEventTimes({
    start_date: e.startDate,
    end_date: e.endDate,
    start_time: e.startTime,
    end_time: e.endTime,
    category,
  });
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
    featured_image: e.image,
    cover_url: e.image,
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

function printGate(rows: ReturnType<typeof buildParityGate>) {
  console.log('\n=== DATE PARITY GATE (10 events, spread across the range) ===\n');
  console.log(
    '| # | source page date | source had a time? | source time text | source ICS range (UTC) | stored DB value | rendered | match |'
  );
  console.log('|---|---|---|---|---|---|---|---|');
  rows.forEach((r, i) => {
    console.log(
      `| ${i + 1} | ${r.source_page_date} | ${r.source_had_a_time} | ${r.source_page_time} | ${r.source_ics_range} | ${r.stored} | ${r.rendered} | ${r.match ? '✅' : '❌'} |`
    );
  });
  const failures = rows.filter((r) => !r.match);
  const violations = rows.flatMap((r) => r.violations.map((v) => `${r.title}: ${v}`));
  console.log(
    `\n${failures.length === 0 && violations.length === 0 ? '✅ GATE PASSED' : `❌ GATE FAILED (${failures.length} mismatch, ${violations.length} assertion violation)`} — ${rows.length - failures.length}/${rows.length} match`
  );
  if (violations.length) {
    console.log('\nASSERTION VIOLATIONS:');
    for (const v of violations) console.log('  ✗ ' + v);
  }
  if (failures.length) {
    console.log('\nMISMATCHES:');
    for (const f of failures) {
      console.log(`  ${f.title}: source ${f.source_ics_range} != stored ${f.stored}`);
    }
  }
  return failures.length === 0 && violations.length === 0;
}

(async () => {
  console.log(`Bahrain Calendar scraper — ${dryRun ? 'DRY RUN (publishes nothing)' : 'PUBLISHING'}\n`);
  const started = Date.now();

  const events = await scrapeAll((m) => console.log('  ' + m));
  console.log(`scraped ${events.length} events with ICS data in ${Math.round((Date.now() - started) / 1000)}s\n`);

  // ── THE GATE. Before anything is written. ───────────────────────────────
  const gateRows = buildParityGate(events, 10);
  const gatePassed = gateRows.length > 0 && printGate(gateRows);

  if (!gatePassed) {
    console.error('\n❌ DATE PARITY GATE FAILED — ABORTING PUBLISH. Nothing inserted.');
    process.exit(1);
  }

  // A listing-vs-ICS mismatch is worth showing even when the gate passes:
  // it means the source's own card flattens a multi-day event.
  const mismatches = events.filter((e) => e.dateMismatch);
  if (mismatches.length) {
    console.log(
      `\nℹ️  ${mismatches.length} event(s) where the listing card date differs from the ICS date (the card flattens multi-day events). The ICS wins.`
    );
    for (const m of mismatches.slice(0, 10)) {
      console.log(`   ${m.title}: card=${m.listingDate} ics=${m.startDate}`);
    }
  }

  if (dryRun) {
    console.log('\n✅ Dry run complete — nothing written.');
    return;
  }

  // ── Existing rows, for dedupe ─────────────────────────────────────────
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

  const stats = { inserted: 0, updated: 0, enriched: 0, errors: 0 };
  for (const e of events) {
    try {
      const row = buildDbRow(e);
      const own = bySourceKey.get(`bc:${e.articleId}`);
      const cross = byCrossSourceKey.get(dedupeKey(e.title, e.startDate, e.venue));

      if (own) {
        const { data: current } = await supabase.from('events').select('slug').eq('id', own.id).single();
        const existingSlug = current?.slug ?? '';
        const { error } = await supabase
          .from('events')
          // is_hidden is deliberately NOT written: visibility is changed only
          // by an explicit hide/unhide operation, never by a re-sync.
          .update({ ...row, is_hidden: own.is_hidden, slug: isUnusableSlug(existingSlug) ? row.slug : existingSlug })
          .eq('id', own.id);
        if (error) { stats.errors++; console.error('  UPDATE FAILED:', e.title, '->', error.message, error.code, error.details); }
        else stats.updated++;
        continue;
      }

      if (cross) {
        // Same event, different source. Enrich, do not duplicate.
        const sources = String(cross.source_name || '').split(',').map((s) => s.trim()).filter(Boolean);
        if (!sources.includes('bahrain_calendar')) sources.push('bahrain_calendar');
        const { error } = await supabase
          .from('events')
          .update({
            description:
              (cross.description && cross.description.length > (e.description?.length ?? 0))
                ? cross.description
                : e.description,
            venue_name: cross.venue_name || e.venue,
            featured_image: cross.featured_image || e.image,
            cover_url: cross.cover_url || e.image,
            booking_url: cross.booking_url || cross.booking_link || e.bookingUrl,
            source_name: sources.join(','),
            raw_date_text: row.raw_date_text,
            raw_time_text: row.raw_time_text,
            raw_end_date_text: row.raw_end_date_text,
            raw_end_time_text: row.raw_end_time_text,
            updated_at: new Date().toISOString(),
          })
          .eq('id', cross.id);
        if (error) { stats.errors++; console.error('  ENRICH FAILED:', e.title, '->', error.message, error.code, error.details); }
        else stats.enriched++;
        continue;
      }

      const { error } = await supabase
        .from('events')
        .insert({ ...row, created_at: new Date().toISOString() });
      if (error) {
        stats.errors++;
        console.error('  INSERT FAILED:', e.title, '->', error.message);
      } else stats.inserted++;
    } catch (err) {
      stats.errors++;
      console.error('  failed:', e.title, err);
    }
  }

  console.log(
    `\nDone in ${Math.round((Date.now() - started) / 1000)}s: ${stats.inserted} inserted, ${stats.updated} updated, ${stats.enriched} enriched (deduped), ${stats.errors} errors.`
  );
  process.exit(stats.errors === 0 ? 0 : 1);
})().catch((e) => {
  console.error('fatal', e);
  process.exit(1);
});
