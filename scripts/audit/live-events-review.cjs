/**
 * THE THREE "ALSO CHECK" ITEMS.
 *
 * 1. The live events with NO VENUE - they must not be in the section.
 * 2. The "packages" - are they separate events?
 * 3. The flag on every card.
 *
 * The data is read straight from the live database.
 */

const fs = require('fs');
const path = require('path');

const env = {};
for (const line of fs.readFileSync(path.join(process.cwd(), '.env.local'), 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  env[m[1]] = v;
}
const BASE = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY;
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };

const SELECT = [
  'id', 'title', 'slug', 'venue_name', 'start_date', 'start_time', 'end_time',
  'time', 'date', 'cover_url', 'category', 'source_name', 'description',
  'source_url', 'is_recurring', 'recurrence_pattern', 'country', 'status', 'is_hidden',
].join(',');

(async () => {
  const r = await fetch(
    `${BASE}/rest/v1/events?select=${SELECT}&status=eq.published&is_hidden=eq.false&limit=2000`,
    { headers: H }
  );
  const rows = await r.json();

  const { liveEventsAt } = await import(
    path.join(process.cwd(), 'src/lib/events/live-events.ts')
  );
  const live = liveEventsAt(rows, new Date());
  const rowOf = (id) => rows.find((x) => x.id === id);

  console.log('');
  console.log('='.repeat(78));
  console.log('  (1) THE LIVE EVENTS WITH NO CONFIRMED VENUE');
  console.log('='.repeat(78));
  for (const e of live) {
    const row = rowOf(e.id);
    const venue = (row.venue_name || '').trim();
    if (venue) continue;
    console.log(`  ${e.title}`);
    console.log(`     the venue_name : ${JSON.stringify(row.venue_name)}`);
    console.log(`     the category   : ${JSON.stringify(row.category)}`);
    console.log(`     the source     : ${row.source_name}`);
    console.log(`     the description: ${String(row.description || '').replace(/\n/g, ' ').slice(0, 160)}`);
    console.log(`     -> NO CONFIRMED VENUE, so it must not be in the section`);
  }

  console.log('');
  console.log('='.repeat(78));
  console.log('  (2) THE "PACKAGES" - SEPARATE EVENTS, OR PARTS OF THE CONCERT?');
  console.log('='.repeat(78));
  for (const needle of ['Abdulmajeed', 'Quarry', 'Rooftop', 'Winter Village']) {
    console.log('');
    console.log(`  ---- the rows matching "${needle}" ----`);
    for (const x of rows.filter((r) => r.title.includes(needle))) {
      console.log(`     ${x.title}`);
      console.log(
        `        the venue: ${JSON.stringify(x.venue_name)}   the time: ${x.start_time || x.time} -> ${x.end_time}   the date: ${x.start_date || x.date}`
      );
      console.log(`        the category: ${x.category}   the source: ${x.source_name}`);
      console.log(`        the source_url: ${String(x.source_url || '').slice(0, 130)}`);
      console.log(`        the description: ${String(x.description || '').replace(/\n/g, ' ').slice(0, 200)}`);
    }
  }

  console.log('');
  console.log('='.repeat(78));
  console.log('  (3) THE FLAG');
  console.log('='.repeat(78));
  const { COUNTRY_FLAGS } = await import(
    path.join(process.cwd(), 'src/lib/country-flags.ts')
  );
  console.log(`  COUNTRY_FLAGS.BH = ${COUNTRY_FLAGS.BH}`);
  console.log(
    `  its code points: ${[...COUNTRY_FLAGS.BH].map((c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).join(' ')}`
  );
  console.log(`  it is the BAHRAIN flag: ${COUNTRY_FLAGS.BH === '\u{1F1E7}\u{1F1EC}'}`);
  console.log('  every live event is a Bahrain row, so every card carries the same flag.');
  const nonBahrain = live.filter((e) => {
    const c = rowOf(e.id).country;
    return c && c !== 'Bahrain';
  });
  console.log(`  the live events that are NOT Bahrain: ${nonBahrain.length}`);
  console.log('');
})().catch((e) => {
  console.error('  THE PROBE FAILED:', e);
  process.exit(2);
});
