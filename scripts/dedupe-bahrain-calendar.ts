/**
 * DEDUPLICATION RUN — Part D.
 *
 * Runs the date-only + fuzzy-title + venue key across every Bahrain Calendar
 * row and every other published event, and reports EVERY merge and EVERY
 * flag before it applies anything.
 *
 *   --dry-run   report only (the default)
 *   --apply     apply the merges
 *
 * On a match:
 *   - the RICHER row survives (a real poster and a real time — normally the
 *     Platinumlist row),
 *   - it is enriched with whatever the other source has that it lacks,
 *   - BOTH sources are recorded on the surviving row,
 *   - the duplicate is hidden (never deleted — the audit trail stays).
 *
 * Below the auto-merge confidence threshold the pair is FLAGGED for Shareef
 * and nothing is published.
 */
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import {
  matchDuplicate,
  buildMerge,
  titleSimilarity,
  venueSimilarity,
  DedupeCandidate,
  MergePlan,
} from '../src/lib/scrapers/dedupe.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: resolve(__dirname, '../.env.local') });
if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
  dotenv.config({ path: '/Users/shareefali/clawd/BahrainNights/.env.local' });
}

const APPLY = process.argv.includes('--apply');
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  db: { schema: 'public' },
  auth: { persistSession: false },
});

(async () => {
  const { data: rows, error } = await supabase
    .from('events')
    .select('*')
    .eq('country', 'Bahrain')
    .in('status', ['published'])
    .limit(2000);
  if (error) { console.error('ERR', error.message); process.exit(1); }

  const all = (rows || []) as unknown as DedupeCandidate[];
  const bahrainCalendar = all.filter((r) => r.source_name === 'bahrain_calendar');
  const others = all.filter((r) => r.source_name !== 'bahrain_calendar');

  console.log(`=== DEDUPE SCAN ===`);
  console.log(`  Bahrain Calendar rows: ${bahrainCalendar.length}`);
  console.log(`  other published rows:  ${others.length}\n`);

  const merges: MergePlan[] = [];
  const flags: { match: ReturnType<typeof matchDuplicate> }[] = [];
  const matchedIds = new Set<string>();

  for (const bc of bahrainCalendar) {
    let best: ReturnType<typeof matchDuplicate> = null;
    for (const other of others) {
      if (matchedIds.has(other.id)) continue;
      const m = matchDuplicate(bc, other);
      if (!m) continue;
      if (!best || m.confidence > best.confidence) best = m;
    }
    if (!best) continue;
    if (best.verdict === 'merge') {
      merges.push(buildMerge(best));
      matchedIds.add(best.existing.id);
    } else {
      flags.push({ match: best });
    }
  }

  console.log(`--- AUTO-MERGE (${merges.length}) ---`);
  for (const m of merges) {
    console.log(
      `\n  "${m.duplicate.title}"  [${m.duplicate.source_name}]  (${m.duplicate.date})`
    );
    console.log(
      `    == "${m.survivor.title}"  [${m.survivor.source_name}]  (${m.survivor.date})`
    );
    console.log(
      `    title ${(m.titleScore * 100).toFixed(0)}%  venue ${(m.venueScore * 100).toFixed(0)}%  ` +
        `-> SURVIVOR: ${m.survivor.source_name}`
    );
    const enrich = Object.keys(m.enrichments);
    console.log(`    enriched with: ${enrich.length ? enrich.join(', ') : '(nothing it lacks)'}`);
    console.log(`    sources on survivor: ${m.sources.join(' + ')}`);
  }

  console.log(`\n--- FLAGGED FOR SHAREEF (${flags.length}) ---`);
  for (const f of flags) {
    if (!f.match) continue;
    console.log(
      `  "${f.match.candidate.title}" (${f.match.candidate.date})  vs  ` +
        `"${f.match.existing.title}" (${f.match.existing.date})`
    );
    console.log(
      `    title ${(f.match.titleScore * 100).toFixed(0)}%  venue ${(f.match.venueScore * 100).toFixed(0)}%  ` +
        `-> BELOW THRESHOLD, not published`
    );
  }

  // Also: are any Bahrain Calendar rows duplicates of EACH OTHER?
  console.log(`\n--- WITHIN BAHRAIN CALENDAR ---`);
  let within = 0;
  for (let i = 0; i < bahrainCalendar.length; i++) {
    for (let j = i + 1; j < bahrainCalendar.length; j++) {
      const m = matchDuplicate(bahrainCalendar[i], bahrainCalendar[j]);
      if (m && m.verdict === 'merge') {
        within++;
        console.log(`  "${m.candidate.title}" == "${m.existing.title}" (title ${(m.titleScore * 100).toFixed(0)}%)`);
      }
    }
  }
  if (within === 0) console.log('  no internal duplicates');

  if (!APPLY) {
    console.log(`\nDRY RUN — nothing changed. ${merges.length} merge(s) would apply, ${flags.length} flagged.`);
    return;
  }

  console.log(`\n--- APPLYING ${merges.length} MERGE(S) ---`);
  for (const m of merges) {
    const updates: Record<string, unknown> = {
      ...m.enrichments,
      source_name: m.sources.join('+'),
      updated_at: new Date().toISOString(),
    };
    const { error: upErr } = await supabase
      .from('events')
      .update(updates)
      .eq('id', m.survivor.id);
    if (upErr) { console.error('  SURVIVOR UPDATE FAILED', m.survivor.title, upErr.message); continue; }

    // The duplicate is hidden, NOT deleted — the audit trail stays.
    const { error: hideErr } = await supabase
      .from('events')
      .update({ is_hidden: true, updated_at: new Date().toISOString() })
      .eq('id', m.duplicate.id);
    if (hideErr) { console.error('  DUPLICATE HIDE FAILED', m.duplicate.title, hideErr.message); continue; }

    console.log(`  ✓ survivor "${m.survivor.title}" | duplicate hidden "${m.duplicate.title}"`);
  }

  // Verify by reading back.
  const { data: after } = await supabase
    .from('events')
    .select('id,title,source_name,is_hidden,start_time,cover_url')
    .in('id', [...merges.map((m) => m.survivor.id), ...merges.map((m) => m.duplicate.id)]);
  console.log('\n--- VERIFY ---');
  for (const r of after || []) {
    console.log(
      `  hidden=${r.is_hidden} src=${r.source_name} time=${r.start_time || 'null'} img=${r.cover_url ? 'yes' : 'NO'}  "${(r.title || '').slice(0, 50)}"`
    );
  }
})();
