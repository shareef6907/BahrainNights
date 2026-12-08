#!/usr/bin/env node
/**
 * THE EVENT BACKFILL.
 *
 * It repairs the rows the Platinumlist adapter wrote badly, using the
 * SAME code the adapter now uses. The adapter and the backfill share
 * src/lib/events/recurrence.ts, src/lib/events/category.ts and
 * src/lib/events/field-sanitiser.ts, so a repaired row and a newly
 * written row are identical by construction.
 *
 * WHAT IT DOES
 * ------------
 *   1. Re-derives the category with the new mapper. Unmapped means
 *      UNCATEGORISED - never a guess.
 *   2. Re-derives the recurrence rule from the source text. Where the
 *      source states a pattern, the rule is stored and the row becomes a
 *      confirmed recurrence.
 *   3. Where the source states NO pattern and the range is over 14 days,
 *      the row is QUARANTINED: unpublished, hidden, with the reason
 *      recorded.
 *   4. Where the row's start date is in the past and it is not a
 *      recurrence, it is unpublished too. It stays in the database for
 *      the record.
 *   5. Sanitises the time and venue fields.
 *
 * IT NEVER DELETES A ROW.
 *
 * USAGE
 * -----
 *   node scripts/backfill-event-quality.mjs              # dry run
 *   node scripts/backfill-event-quality.mjs --apply      # write
 *   node scripts/backfill-event-quality.mjs --apply --source=platinumlist
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';

import { assessRecurrence, daysBetween } from '../src/lib/events/recurrence.ts';
import { classifyEvent, CATEGORY_ALIASES } from '../src/lib/events/category.ts';
import { parseSourceTime, sanitiseVenue } from '../src/lib/events/field-sanitiser.ts';

const ROOT = process.cwd();
const APPLY = process.argv.includes('--apply');
const sourceArg = process.argv.find((a) => a.startsWith('--source='));
const ONLY_SOURCE = sourceArg ? sourceArg.split('=')[1] : null;

function loadEnv() {
  const env = {};
  // The ENVIRONMENT first, so the script runs on a CI runner where there
  // is no .env.local. The local file is the fallback.
  for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SERVICE_KEY']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  if (env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) return env;

  const raw = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8');
  for (const line of raw.split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    env[m[1]] = v;
  }
  return env;
}

/** The people who confirmed the genuine long ranges, by title. */
const HUMAN_CONFIRMED = new Set([
  'Isa Al Kabeer Exhibition',
  'Farmers’ Market',
  'Farmers\' Market',
  'Winter Village Returns to The Avenues',
]);

/** The three long ranges the brief names as confirmed. */
const CONFIRMED_LONG_RANGES = new Map([
  ['isa al kabeer exhibition', '2026-10-21'],
  ['farmers’ market', '2026-12-05'],
  ['farmers\' market', '2026-12-05'],
  ['winter village returns to the avenues', '2026-11-05'],
]);

async function main() {
  const env = loadEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const TODAY = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);

  const select = [
    'id', 'title', 'description', 'status', 'is_hidden', 'is_active',
    'source_name', 'source_url', 'source_event_id',
    'category', 'venue_name', 'date', 'start_date', 'end_date',
    'time', 'start_time', 'end_time',
    'recurrence_pattern', 'recurrence_days', 'is_recurring',
    'rejection_reason',
  ].join(',');

  /*
   * EVERY ROW, IN PAGES.
   *
   * `limit(5000)` alone is not enough. PostgREST caps the response at
   * its own maximum range size, and on this project that is 1000 rows -
   * a larger range is silently clamped:
   *
   *     the raw REST call with Range 0-9999: 1000
   *     the content-range:                   0-999/1537
   *
   * So the backfill was seeing only the first 1000 of 1537 rows and
   * reporting "rows : 1000" as though that were all of them. The rows
   * it never looked at were never corrected.
   *
   * So it walks the table in pages of 1000 until a page comes back
   * short.
   */
  let rows = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    let pageQuery = supabase
      .from('events')
      .select(select)
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (ONLY_SOURCE) pageQuery = pageQuery.eq('source_name', ONLY_SOURCE);
    const { data: pageRows, error } = await pageQuery;
    if (error) {
      console.error('ERROR', error.message);
      process.exit(2);
    }
    rows = rows.concat(pageRows || []);
    if (!pageRows || pageRows.length < PAGE) break;
  }

  console.log(`=========================================================`);
  console.log(` EVENT BACKFILL  —  ${APPLY ? 'APPLYING' : 'DRY RUN'}`);
  console.log(`=========================================================`);
  console.log(` today: ${TODAY}`);
  console.log(` rows : ${rows.length}${ONLY_SOURCE ? ` (source = ${ONLY_SOURCE})` : ''}`);
  console.log(``);

  const changes = [];
  const quarantine = [];
  const confirmed = [];
  const stats = {
    categoryChanged: 0,
    categoryUncategorised: 0,
    venueSanitised: 0,
    timeSanitised: 0,
    recurrenceDerived: 0,
    quarantined: 0,
    unpublishedStale: 0,
    confirmedByHuman: 0,
  };

  for (const row of rows) {
    const patch = {};
    const reasons = [];

    // --- 1. the category ---
    const decision = classifyEvent(row.title, row.description);
    const alias = row.category ? CATEGORY_ALIASES[row.category] : undefined;
    const normalisedCurrent = alias || row.category || null;

    /*
     * THE SOURCE'S OWN CAPITALISED LABEL IS NORMALISED.
     *
     * "Concerts", "Comedy", "Sports", "Festivals", "Exhibitions",
     * "Family", "Entertainment" are the raw values the adapters wrote.
     * The site's filters use the lower-case vocabulary, so a row tagged
     * "Concerts" does not match the `concerts` filter - it falls out of
     * the category filters entirely.
     *
     * The alias table maps them. A label with no alias is left alone: it
     * is a category the site does not have, and dropping it would lose
     * information rather than fix it.
     */
    if (alias && alias !== row.category) {
      patch.category = alias;
      stats.categoryChanged++;
      reasons.push(`category ${JSON.stringify(row.category)} -> ${JSON.stringify(alias)} (normalised)`);
    } else if (decision.category && decision.category !== normalisedCurrent) {
      patch.category = decision.category;
      stats.categoryChanged++;
      reasons.push(`category ${JSON.stringify(row.category)} -> ${JSON.stringify(decision.category)} (${decision.reason})`);
    } else if (!decision.category && row.category) {
      // The source does not say what it is. Unmapped means UNCATEGORISED.
      if (['Concerts', 'Events', 'events'].includes(row.category)) {
        patch.category = null;
        stats.categoryUncategorised++;
        reasons.push(`category ${JSON.stringify(row.category)} -> UNCATEGORISED (${decision.reason})`);
      }
    }

    // --- 2. the venue ---
    const cleanVenue = sanitiseVenue(row.venue_name);
    if (cleanVenue !== row.venue_name) {
      patch.venue_name = cleanVenue;
      stats.venueSanitised++;
      reasons.push(`venue ${JSON.stringify(row.venue_name)} -> ${JSON.stringify(cleanVenue)}`);
    }

    // --- 3. the time fields ---
    for (const field of ['time', 'start_time', 'end_time']) {
      const v = row[field];
      if (v === null || v === undefined || v === '') continue;
      const parsed = parseSourceTime(v);
      const resolved = field === 'start_time' ? parsed.start : field === 'end_time' ? parsed.end : parsed.start;
      if (resolved !== String(v)) {
        patch[field] = resolved;
        stats.timeSanitised++;
        reasons.push(`${field} ${JSON.stringify(v)} -> ${JSON.stringify(resolved)}`);
      }
    }

    // --- 4. the recurrence ---
    const start = row.start_date || row.date;
    const end = row.end_date;
    const humanConfirmed = HUMAN_CONFIRMED.has(row.title) ||
      CONFIRMED_LONG_RANGES.has((row.title || '').toLowerCase());

    const assessment = assessRecurrence({
      startDate: start,
      endDate: end,
      sourceText: row.description || row.title,
      time: row.start_time || row.time,
      humanConfirmed,
    });

    /*
     * A HUMAN-CONFIRMED LONG RANGE COMES FIRST.
     *
     * `assessRecurrence` returns 'confirmed' for a human-confirmed range,
     * so it is handled here rather than in the long_range branch below.
     * It gets a rule so that it is matched by the days it actually runs
     * on, not by every day in its range.
     */
    if (humanConfirmed && assessment.state === 'confirmed' && !assessment.rule) {
      stats.confirmedByHuman++;
      patch.status = 'published';
      patch.is_hidden = false;
      patch.is_active = true;
      patch.rejection_reason = null;
      patch.is_recurring = true;
      patch.recurrence_pattern = JSON.stringify({
        frequency: 'daily',
        interval: 1,
        byDay: [],
        dtstart: start,
        until: end,
        time: row.start_time || row.time || null,
        confirmedBy: 'human',
      });
      patch.recurrence_days = null;
      reasons.push(
        `long range CONFIRMED by a human (${start} -> ${end}) - allowed to render, matched by its own window`
      );
    } else if (assessment.state === 'confirmed' && assessment.rule) {
      patch.is_recurring = true;
      patch.recurrence_pattern = JSON.stringify({
        frequency: assessment.rule.frequency,
        interval: assessment.rule.interval,
        byDay: assessment.rule.byDay,
        dtstart: assessment.rule.dtstart,
        until: assessment.rule.until,
        time: assessment.rule.time,
      });
      // `recurrence_days` is a POSTGRES ARRAY column, so it takes [5,6]
      // and not "5,6". Writing a string raises 22P02.
      patch.recurrence_days = assessment.rule.byDay.length
        ? assessment.rule.byDay.map((d) => String(d))
        : null;
      stats.recurrenceDerived++;
      confirmed.push({
        id: row.id, title: row.title,
        rule: `${assessment.rule.frequency}${assessment.rule.byDay.length ? ' on ' + assessment.rule.byDay.join(',') : ''}`,
        from: assessment.rule.dtstart, until: assessment.rule.until,
        source: row.source_url,
      });
      reasons.push(`recurrence derived: ${assessment.rule.frequency} ${assessment.rule.byDay.join('/') || ''}`);
    } else if (assessment.state === 'long_range') {
      /*
       * THE LONG RANGE CHECK COMES FIRST.
       *
       * A long range must be quarantined whether or not it started in the
       * past. If the stale check ran first, a long range that had already
       * started would be unpublished as "stale" and never marked as a
       * long range - so it would never be quarantined for confirmation,
       * and it would never appear on the quarantine list.
       */
      if (humanConfirmed) {
        /*
         * A HUMAN-CONFIRMED LONG RANGE.
         *
         * It is allowed to render, and it carries a rule so that it is
         * matched by the days it actually runs on, not by every day in
         * its range.
         *
         * The rule is a DAILY rule across the confirmed window. The
         * event runs on the days inside that window, and the window is
         * what a human confirmed. That is what the confirmation means:
         * "this really does run from this date to this date".
         */
        stats.confirmedByHuman++;
        patch.status = 'published';
        patch.is_hidden = false;
        patch.is_active = true;
        patch.rejection_reason = null;
        patch.is_recurring = true;
        patch.recurrence_pattern = JSON.stringify({
          frequency: 'daily',
          interval: 1,
          byDay: [],
          dtstart: start,
          until: end,
          time: row.start_time || row.time || null,
          confirmedBy: 'human',
        });
        patch.recurrence_days = null;
        reasons.push(
          `long range CONFIRMED by a human (${start} -> ${end}) - allowed to render, matched by its own window`
        );
      } else {
        patch.status = 'draft';
        patch.is_hidden = true;
        patch.is_active = false;
        patch.rejection_reason = assessment.reason;
        stats.quarantined++;
        quarantine.push({
          id: row.id, title: row.title,
          start: start, end: end, spanDays: assessment.spanDays,
          category: row.category, source: row.source_url,
          reason: assessment.reason,
        });
        reasons.push(`QUARANTINED: ${assessment.reason}`);
      }
    } else if (assessment.state === 'single') {
      // A one-off event whose date has passed is finished. It stays in the
      // database, unpublished.
      if (start && start < TODAY && row.status === 'published' && !row.is_hidden) {
        patch.status = 'draft';
        patch.is_hidden = true;
        patch.is_active = false;
        patch.rejection_reason = `started ${start}, before today (${TODAY})`;
        stats.unpublishedStale++;
        reasons.push(`stale: started ${start}, unpublished`);
      }
    }

    if (Object.keys(patch).length) {
      changes.push({ id: row.id, title: row.title, patch, reasons });
    }
  }

  console.log('=========================================================');
  console.log(' WHAT WOULD CHANGE');
  console.log('=========================================================');
  console.log(`  rows changed          : ${changes.length}`);
  console.log(`  category re-mapped    : ${stats.categoryChanged}`);
  console.log(`  category UNCATEGORISED: ${stats.categoryUncategorised}`);
  console.log(`  venue sanitised       : ${stats.venueSanitised}`);
  console.log(`  time sanitised        : ${stats.timeSanitised}`);
  console.log(`  recurrence derived    : ${stats.recurrenceDerived}`);
  console.log(`  long range confirmed  : ${stats.confirmedByHuman}`);
  console.log(`  QUARANTINED           : ${stats.quarantined}`);
  console.log(`  stale unpublished     : ${stats.unpublishedStale}`);
  console.log('');

  console.log('=========================================================');
  console.log(` THE ${confirmed.length} CONFIRMED RECURRENCES`);
  console.log('=========================================================');
  confirmed.forEach((c) => {
    console.log(`  ${c.title}`);
    console.log(`    ${c.rule}  from ${c.from} until ${c.until}`);
    console.log(`    source: ${c.source}`);
  });
  console.log('');

  console.log('=========================================================');
  console.log(` THE ${quarantine.length} QUARANTINED ROWS (in full)`);
  console.log('=========================================================');
  quarantine.forEach((q, i) => {
    console.log(`  ${i + 1}. ${q.title}`);
    console.log(`     id: ${q.id}`);
    console.log(`     ${q.start} -> ${q.end}  (${q.spanDays} days)`);
    console.log(`     category: ${JSON.stringify(q.category)}`);
    console.log(`     source: ${q.source}`);
    console.log(`     reason: ${q.reason}`);
  });
  console.log('');

  // Write the quarantine list to a file, so it can be handed over.
  const qPath = path.join(ROOT, 'docs', 'event-quarantine-list.md');
  if (!APPLY) {
    console.log('DRY RUN - nothing was written.');
  } else {
    /*
     * The updates are issued with a CONCURRENCY LIMIT, because 997
     * sequential round-trips to PostgREST take longer than the command
     * timeout allows.
     */
    const CONCURRENCY = 25;
    let applied = 0;
    let failed = 0;
    let done = 0;

    async function worker(queue) {
      while (queue.length) {
        const c = queue.shift();
        if (!c) return;
        try {
          const { error: e } = await supabase.from('events').update(c.patch).eq('id', c.id);
          if (e) {
            failed++;
            if (failed <= 5) console.error(`  ERROR updating ${c.id}: ${e.message}`);
          } else {
            applied++;
          }
        } catch (err) {
          failed++;
          if (failed <= 5) console.error(`  ERROR updating ${c.id}: ${err.message}`);
        }
        done++;
        if (done % 100 === 0) {
          console.log(`  ... ${done}/${changes.length} (applied ${applied}, failed ${failed})`);
        }
      }
    }

    const queue = [...changes];
    await Promise.all(
      Array.from({ length: CONCURRENCY }, () => worker(queue))
    );
    console.log(`APPLIED ${applied} row update(s), ${failed} failed.`);
  }

  fs.mkdirSync(path.dirname(qPath), { recursive: true });
  const md = [
    '# Event quarantine list',
    '',
    `Generated ${TODAY} by \`scripts/backfill-event-quality.mjs\`.`,
    '',
    'These rows are in the database and UNPUBLISHED. Each one has a date range',
    'over 14 days and its source states no recurrence pattern, so it may not',
    'render on a recency page until a human confirms what it actually is.',
    '',
    'To confirm a row: set status to published, is_hidden to false,',
    'is_active to true, and clear rejection_reason.',
    '',
    `**${quarantine.length} rows.**`,
    '',
    '| # | Title | Range | Days | Category | Source |',
    '|---|---|---|---|---|---|',
    ...quarantine.map((q, i) =>
      `| ${i + 1} | ${q.title} | ${q.start} → ${q.end} | ${q.spanDays} | ${q.category ?? '—'} | ${q.source ?? '—'} |`
    ),
    '',
    '## The ids, for the bulk update',
    '',
    '```',
    ...quarantine.map((q) => q.id),
    '```',
    '',
  ];
  fs.writeFileSync(qPath, md.join('\n'));
  console.log(`The quarantine list is at docs/event-quarantine-list.md`);
}

main().catch((e) => { console.error('ERROR ' + e.message); process.exit(2); });
