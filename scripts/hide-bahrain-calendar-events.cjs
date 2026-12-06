/**
 * Hide every Bahrain Calendar-sourced event from the live site.
 *
 * ONE FLAG, ONE UPDATE, NO DELETION.
 *
 * The flag is `is_hidden = true`, because that is the flag every event
 * surface already filters on:
 *   src/app/events/page.tsx        .eq('status','published').eq('is_hidden', false)
 *   src/app/api/events/route.ts    .eq('status','published').eq('is_hidden', false)
 *   src/app/calendar/page.tsx      .eq('status','published').eq('is_hidden', false)
 *   src/app/tonight/page.tsx       .eq('status','published').eq('is_hidden', false)
 *   src/app/sitemap.ts             .eq('status','published').eq('is_hidden', false)
 *   src/app/weekend-in-bahrain/... .eq('status','published').eq('is_hidden', false)
 *   src/app/bahrain-nightlife-...  .eq('status','published').eq('is_hidden', false)
 *
 * The rows, and every audit column on them (raw_date_text, raw_time_text,
 * raw_end_date_text, raw_end_time_text), are left exactly as they are.
 * Nothing is deleted, and nothing else about the row is touched.
 */
require('dotenv').config({ path: '/Users/shareefali/clawd/BahrainNights/.env.local' });
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  db: { schema: 'public' }, auth: { persistSession: false },
});

(async () => {
  // What is out there right now?
  const { data: before, error: e1 } = await supabase
    .from('events')
    .select('id,title,is_hidden,status,is_active,raw_date_text')
    .eq('source_name', 'bahrain_calendar');
  if (e1) { console.error('ERR', e1.message); process.exit(1); }

  const visible = before.filter((r) => r.is_hidden === false);
  console.log(`Bahrain Calendar rows: ${before.length}`);
  console.log(`  currently VISIBLE (is_hidden=false): ${visible.length}`);
  console.log(`  already hidden: ${before.length - visible.length}`);

  if (visible.length === 0) {
    console.log('Nothing to hide — already hidden.');
    return;
  }

  // THE UPDATE. One flag. No deletion.
  const { data: updated, error: e2 } = await supabase
    .from('events')
    .update({ is_hidden: true })
    .eq('source_name', 'bahrain_calendar')
    .eq('is_hidden', false)
    .select('id,title');
  if (e2) { console.error('ERR', e2.message); process.exit(1); }

  console.log(`\nHIDDEN: ${(updated || []).length} rows`);

  // Verify by reading back.
  const { data: after, error: e3 } = await supabase
    .from('events')
    .select('id,title,is_hidden,status,is_active,raw_date_text,raw_time_text,raw_end_date_text,raw_end_time_text,start_date,end_date,start_time,end_time,source_name,source_event_id,source_url')
    .eq('source_name', 'bahrain_calendar');
  if (e3) { console.error('ERR', e3.message); process.exit(1); }

  const stillVisible = after.filter((r) => r.is_hidden === false);
  const noAudit = after.filter((r) => !r.raw_date_text);
  const deleted = after.length !== before.length;

  console.log('\n=== VERIFY ===');
  console.log(`  rows now: ${after.length} (was ${before.length}) — ${deleted ? 'ROW COUNT CHANGED!' : 'no rows deleted ✓'}`);
  console.log(`  still visible on the site: ${stillVisible.length} ${stillVisible.length === 0 ? '✓' : '✗'}`);
  console.log(`  audit columns intact (raw_date_text present): ${after.length - noAudit.length}/${after.length} ${noAudit.length === 0 ? '✓' : '✗'}`);
  console.log(`  all is_hidden=true: ${after.every((r) => r.is_hidden === true) ? '✓' : '✗'}`);
  console.log(`  status/source/audit untouched: ${after.every((r) => r.status === 'published' && r.source_name === 'bahrain_calendar') ? '✓' : '✗'}`);
  console.log('\n  hidden rows:');
  for (const r of after) {
    console.log(`    ${String(r.start_date).padEnd(11)} ${String(r.title).slice(0, 44).padEnd(46)} raw=${String(r.raw_date_text).slice(0, 20)}`);
  }
})();
