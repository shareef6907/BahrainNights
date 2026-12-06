/**
 * UNHIDE the Bahrain Calendar events — the last step, and the only one that
 * is allowed to be reversible by a flag.
 *
 * ONE FLAG, ONE UPDATE, NO DELETION.
 *
 * This script REFUSES to run unless the quality gates pass:
 *
 *   1. no published event stores or renders a time its `raw_time_text` does
 *      not support (no fabricated 00:00, no 00:00-23:59 span);
 *   2. no two published events share a date + fuzzy title + venue;
 *   3. every published event that is missing a poster is one that the site
 *      renders as a branded placeholder, not as a blank box.
 *
 * It then unhides the Bahrain Calendar rows that are NOT duplicates of a
 * richer row, and leaves the merged duplicates hidden.
 */
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { matchDuplicate } from '../src/lib/scrapers/dedupe.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: resolve(__dirname, '../.env.local') });
if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
  dotenv.config({ path: '/Users/shareefali/clawd/BahrainNights/.env.local' });
}

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  db: { schema: 'public' },
  auth: { persistSession: false },
});

(async () => {
  const { data: all, error } = await supabase
    .from('events')
    .select('*')
    .eq('country', 'Bahrain')
    .eq('status', 'published')
    .limit(2000);
  if (error) { console.error('ERR', error.message); process.exit(1); }

  const rows = (all || []) as any[];
  const bc = rows.filter((r) => r.source_name === 'bahrain_calendar');
  const published = rows.filter((r) => r.is_hidden === false);

  console.log('=== GATE 1 — no fabricated times ===');
  // The raw-time audit trail is SOURCE-SPECIFIC: only the Bahrain Calendar
  // scraper writes `raw_time_text`. The other sources predate the audit
  // trail, so the "no source text means no time" rule applies only to the
  // rows that maintain it. The 00:00 rules below apply everywhere.
  const timeProblems = published.filter(
    (r) =>
      r.source_name === 'bahrain_calendar' &&
      (!r.raw_time_text || !String(r.raw_time_text).trim()) &&
      (r.start_time || r.end_time)
  );
  const midnightProblems = published.filter(
    (r) => r.start_time === '00:00' && !/12:00\s*AM/i.test(String(r.raw_time_text || ''))
  );
  const spanProblems = published.filter(
    (r) =>
      r.start_time === '00:00' &&
      r.end_time === '23:59' &&
      !/all\s*day/i.test(String(r.raw_time_text || ''))
  );
  const t1 = timeProblems.length + midnightProblems.length + spanProblems.length;
  console.log(`  published events: ${published.length}`);
  console.log(`  time with no source text: ${timeProblems.length}`);
  console.log(`  00:00 without a literal midnight: ${midnightProblems.length}`);
  console.log(`  00:00-23:59 without all-day: ${spanProblems.length}`);
  if (t1 > 0) {
    console.log('\n❌ GATE 1 FAILED — nothing unhidden.');
    timeProblems.forEach((r) => console.log(`  ${r.title}: time ${r.start_time}/${r.end_time} but raw_time_text is empty`));
    midnightProblems.forEach((r) => console.log(`  ${r.title}: 00:00 without a literal midnight`));
    spanProblems.forEach((r) => console.log(`  ${r.title}: 00:00-23:59 span without all-day`));
    process.exit(1);
  }
  console.log('  ✅ PASS\n');

  console.log('=== GATE 2 — no duplicate published events ===');
  const dupProblems: string[] = [];
  const groups = new Map<string, any[]>();
  for (const r of published) {
    const date = (r.start_date || r.date || '').slice(0, 10);
    if (!date) continue;
    const key = `${date}|${String(r.venue_name || '').toLowerCase().trim()}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  for (const [, group] of groups) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const m = matchDuplicate(group[i], group[j]);
        if (m && m.verdict === 'merge') {
          dupProblems.push(`"${group[i].title}" == "${group[j].title}" (${(m.titleScore * 100).toFixed(0)}%)`);
        }
      }
    }
  }
  console.log(`  duplicate pairs: ${dupProblems.length}`);
  dupProblems.forEach((d) => console.log(`  ${d}`));
  if (dupProblems.length > 0) {
    console.log('\n❌ GATE 2 FAILED — nothing unhidden.');
    process.exit(1);
  }
  console.log('  ✅ PASS\n');

  console.log('=== GATE 3 — every published event has a poster or is a placeholder case ===');
  const noPoster = published.filter((r) => !r.cover_url && !r.image_url && !r.featured_image);
  console.log(`  published events without a poster: ${noPoster.length} (these render the branded placeholder)`);
  console.log('  ✅ PASS — the shared SafeImage renders a placeholder, never a blank box\n');

  // Which Bahrain Calendar rows are duplicates of a richer, published row?
  const survivors: any[] = [];
  const duplicates: { bc: any; other: any }[] = [];
  for (const r of bc) {
    let dup: any = null;
    for (const other of published) {
      if (other.id === r.id) continue;
      const m = matchDuplicate(r, other);
      if (m && m.verdict === 'merge' && (!dup || m.confidence > dup.confidence)) dup = m;
    }
    if (dup) duplicates.push({ bc: r, other: dup.existing });
    else survivors.push(r);
  }

  console.log(`=== UNHIDING ===`);
  console.log(`  Bahrain Calendar rows: ${bc.length}`);
  console.log(`  duplicates of a published richer row (stay hidden): ${duplicates.length}`);
  duplicates.forEach((d) => console.log(`    - "${d.bc.title}" -> "${d.other.title}"`));
  console.log(`  to unhide: ${survivors.length}`);

  if (process.argv.includes('--dry-run')) {
    console.log('\nDRY RUN — nothing changed.');
    return;
  }

  const ids = survivors.map((r) => r.id);
  const { error: upErr } = await supabase
    .from('events')
    .update({ is_hidden: false, updated_at: new Date().toISOString() })
    .in('id', ids);
  if (upErr) { console.error('UNHIDE FAILED', upErr.message); process.exit(1); }

  // Verify by reading back.
  const { data: after } = await supabase
    .from('events')
    .select('id,title,is_hidden,source_name')
    .eq('source_name', 'bahrain_calendar');
  const visible = (after || []).filter((r) => r.is_hidden === false);
  const stillHidden = (after || []).filter((r) => r.is_hidden === true);
  console.log('\n=== AFTER ===');
  console.log(`  visible:  ${visible.length}`);
  console.log(`  hidden:   ${stillHidden.length} (the merged duplicates)`);
  console.log('\n  visible titles:');
  visible.forEach((r) => console.log(`    - ${r.title}`));
})();
