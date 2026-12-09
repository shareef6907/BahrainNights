/**
 * RETROACTIVE TIME REPAIR — Part B rule 6.
 *
 * "audit all 19 published rows. Any time that was defaulted rather than
 *  extracted gets nulled. Re-verify each against its source page. Report
 *  how many had a real source time and how many were fabricated."
 *
 * The first run stored a time for EVERY event, derived from the ICS
 * instant. For an event whose source page displays no time that instant is
 * MIDNIGHT — a placeholder — so what we stored was a fabrication. The site
 * rendered "Thursday, December 3, 2026 · 12:00 AM" and a When row reading
 * "12:00 AM – 11:59 PM" for a day-long festival.
 *
 * This re-reads each event's SOURCE PAGE and writes the truth:
 *   - source displays a time  → store that time, verbatim in raw_time_text
 *   - source displays no time → start_time / end_time / time are NULL
 *
 * Nothing else on the row is touched. The rows stay hidden.
 */
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { scrapeAll } from '../src/lib/scrapers/bahrain-calendar.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: resolve(__dirname, '../.env.local') });
if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
  dotenv.config({ path: '/Users/shareefali/clawd/BahrainNights/.env.local' });
}
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  db: { schema: 'public' }, auth: { persistSession: false },
});

(async () => {
  const events = await scrapeAll((m: string) => console.log('  ' + m));

  const { data: rows, error } = await supabase
    .from('events')
    .select('id,title,start_time,end_time,time,raw_time_text,source_event_id,source_url,is_hidden')
    .eq('source_name', 'bahrain_calendar');
  if (error) { console.error('ERR', error.message); process.exit(1); }

  // Index the scraped events by the source slug, which is in source_url.
  const bySlug = new Map<string, any>();
  for (const e of events) {
    const slug = e.ics ? e.ics.sourceUrl.split('/en/')[1] : e.slug;
    bySlug.set(slug, e);
  }

  let realTime = 0;
  let fabricated = 0;
  let noChange = 0;

  for (const row of rows || []) {
    const slug = String(row.source_url || '').split('/en/')[1];
    const e = bySlug.get(slug);
    if (!e) {
      console.log(`  ?  ${row.title}: no scraped counterpart for "${slug}" — left alone`);
      noChange++;
      continue;
    }

    const sourceTime = e.rawTimeText;               // the source's OWN text, or null
    const startTime = e.startTime;                   // parsed, or null
    const endTime = e.endTime;

    const before = `${row.start_time ?? 'null'}/${row.end_time ?? 'null'}`;
    const after = `${startTime ?? 'null'}/${endTime ?? 'null'}`;

    if (sourceTime) {
      realTime++;
    } else {
      fabricated++;
    }

    if (before === after && (row.raw_time_text ?? null) === (sourceTime ?? null)) {
      noChange++;
      console.log(`  =  ${row.title}: already correct (${after})`);
      continue;
    }

    const { error: upErr } = await supabase
      .from('events')
      .update({
        start_time: startTime,
        end_time: endTime,
        time: startTime,
        raw_time_text: sourceTime,
        raw_end_time_text: endTime,
        updated_at: new Date().toISOString(),
      })
      .eq('id', row.id);
    if (upErr) { console.error('  UPDATE FAILED', row.title, upErr.message); process.exit(1); }

    console.log(
      `  ${sourceTime ? '✓' : '✗'}  ${row.title}: ${before} → ${after}` +
        (sourceTime ? `  (source shows "${sourceTime}")` : '  (source shows NO TIME — nulled)')
    );
  }

  // Verify by reading back.
  const { data: after } = await supabase
    .from('events')
    .select('title,start_time,end_time,time,raw_time_text,is_hidden')
    .eq('source_name', 'bahrain_calendar');
  const withTime = (after || []).filter((r) => r.start_time);
  const withoutTime = (after || []).filter((r) => !r.start_time);
  const midnight = (after || []).filter((r) => r.start_time === '00:00');
  const stillHidden = (after || []).filter((r) => r.is_hidden === true);

  console.log('\n=== AFTER THE REPAIR ===');
  console.log(`  rows: ${(after || []).length}`);
  console.log(`  with a REAL source time: ${withTime.length}`);
  console.log(`  with NO time (nulled):   ${withoutTime.length}`);
  console.log(`  still storing 00:00:     ${midnight.length} ${midnight.length === 0 ? '✓' : '✗'}`);
  console.log(`  still hidden:            ${stillHidden.length}/${(after || []).length}`);
  console.log(`\n  real source time: ${realTime} | fabricated and nulled: ${fabricated} | left alone: ${noChange}`);
})();
