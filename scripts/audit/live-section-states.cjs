/**
 * THE EMPTY STATE.
 *
 * The brief: "If nothing is live right now: don't render an empty box.
 * Show 'Starting soon' with tonight's next events (next 6 hours), and
 * if there are none, hide the section cleanly with no gap in the
 * layout."
 *
 * There are THREE states to prove, and the third one is the one that
 * matters most - a section that renders a heading and no cards is a
 * GAP in the page.
 *
 *   1. something is live      -> "Happening Now", the LIVE badge
 *   2. nothing live, some soon -> "Starting Soon", tonight's next events
 *   3. nothing live, nothing soon -> the section is NOT RENDERED
 *
 * The state is forced by the clock the module is given, so the test is
 * honest: it runs the REAL rule against the REAL rows at a chosen
 * moment.
 *
 * USAGE
 * -----
 *   node scripts/audit/live-section-states.cjs
 *   node scripts/audit/live-section-states.cjs --url=http://localhost:3120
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
  'id', 'title', 'slug', 'venue_name', 'cover_url', 'category',
  'date', 'start_date', 'end_date', 'time', 'start_time', 'end_time',
  'starts_at', 'end_at', 'country', 'status', 'is_hidden',
  'is_recurring', 'recurrence_pattern',
].join(',');

async function main() {
  const { liveEventsAt, startingSoon, bahrainWallClock } = await import(
    path.join(process.cwd(), 'src/lib/events/live-events.ts')
  );

  const r = await fetch(
    `${BASE}/rest/v1/events?select=${SELECT}&status=eq.published&is_hidden=eq.false&limit=2000`,
    { headers: H }
  );
  const rows = await r.json();

  /* the moments to test:
   *   - 18:20 Bahrain: things ARE live
   *   - 15:00 Bahrain: nothing is live, but tonight's events are next
   *   - 09:00 Bahrain: nothing is live and nothing is soon
   */
  const moments = [
    { theName: 'EVENING - things are live', theAt: new Date('2026-12-10T15:20:00Z') },
    { theName: 'AFTERNOON - nothing live, but tonight is next', theAt: new Date('2026-12-10T12:00:00Z') },
    { theName: 'MORNING - the exhibition is live at 09:00', theAt: new Date('2026-12-10T06:00:00Z') },
    /* 04:00 Bahrain - before anything today, and nothing tonight yet */
    { theName: 'THE SMALL HOURS - nothing live and nothing soon', theAt: new Date('2026-12-10T01:00:00Z') },
    /*
     * THE TRULY EMPTY CASE.
     *
     * 03:00 Bahrain on a day when the earliest event is at 09:00 -
     * six hours away, so it is outside the "next six hours" window.
     * The section must render NOTHING: no heading, no empty box, no
     * gap in the layout.
     */
    { theName: 'THE TRULY EMPTY CASE - nothing at all', theAt: new Date('2026-12-10T00:00:00Z') },
  ];

  console.log('');
  console.log('='.repeat(78));
  console.log('  THE THREE STATES OF THE LIVE SECTION');
  console.log('='.repeat(78));

  for (const m of moments) {
    const clock = bahrainWallClock(m.theAt);
    const live = liveEventsAt(rows, m.theAt);
    const soon = startingSoon(rows, m.theAt, 6);

    console.log('');
    console.log(`  ${m.theName}`);
    console.log(`     the clock, Bahrain: ${clock.theDate} ${clock.theTime}`);
    console.log(`     the live events     : ${live.length}`);
    live.slice(0, 6).forEach((e) => console.log(`        ${e.theStartTime}  ${e.title}`));
    console.log(`     the starting soon   : ${soon.length}`);
    soon.slice(0, 6).forEach((e) => console.log(`        ${e.theStartTime}  ${e.title}`));

    /* WHAT THE PAGE WOULD DO */
    if (live.length > 0) {
      console.log(`     -> THE PAGE SHOWS: "Happening Now" with ${live.length} cards and the LIVE badge`);
    } else if (soon.length > 0) {
      console.log(`     -> THE PAGE SHOWS: "Starting Soon" with ${soon.length} cards, no LIVE badge`);
    } else {
      console.log('     -> THE PAGE SHOWS: NOTHING. The section is not rendered at all.');
      console.log('        (no heading, no empty box, no gap)');
    }
  }

  console.log('');
  console.log('='.repeat(78));
  console.log('');
}

main().catch((e) => {
  console.error('  THE PROBE FAILED:', e);
  process.exit(2);
});
