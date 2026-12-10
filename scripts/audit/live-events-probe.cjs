/**
 * WHAT IS LIVE RIGHT NOW.
 *
 * THE SQL RESULT, printed.
 *
 * This script uses the SAME module the page uses -
 * src/lib/events/live-events.ts - so the number it prints and the
 * number the page renders cannot disagree. A second implementation of
 * the rule would drift, and the drift would be invisible.
 *
 * It prints the live events and the ones starting soon, with the
 * Bahrain clock, so the page can be checked against it.
 *
 * USAGE
 * -----
 *   node scripts/audit/live-events-probe.cjs
 *   node scripts/audit/live-events-probe.cjs --at=2026-12-10T15:00:00Z
 */

const fs = require('fs');
const path = require('path');

/* the env, the same way the app reads it */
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

async function main() {
  const args = process.argv.slice(2);
  const atArg = args.find((a) => a.startsWith('--at='));
  const at = atArg ? new Date(atArg.slice(5)) : new Date();

  const {
    liveEventsAt,
    startingSoon,
    bahrainWallClock,
  } = await import(path.join(process.cwd(), 'src/lib/events/live-events.ts'));

  const SELECT = [
    'id', 'title', 'slug', 'venue_name', 'cover_url', 'category',
    'date', 'start_date', 'end_date', 'time', 'start_time', 'end_time',
    'starts_at', 'end_at', 'country', 'status', 'is_hidden',
    'is_recurring', 'recurrence_pattern',
  ].join(',');

  console.log('');
  console.log('='.repeat(78));
  console.log('  WHAT IS LIVE RIGHT NOW');
  console.log(`  the wall clock, UTC    : ${at.toISOString()}`);
  const clock = bahrainWallClock(at);
  console.log(`  the wall clock, Bahrain: ${clock.theDate} ${clock.theTime}`);
  console.log('='.repeat(78));

  const r = await fetch(
    `${BASE}/rest/v1/events?select=${SELECT}&status=eq.published&is_hidden=eq.false&limit=2000`,
    { headers: H }
  );
  const rows = await r.json();
  console.log(`  the published, visible rows fetched: ${rows.length}`);

  const live = liveEventsAt(rows, at);
  const soon = startingSoon(rows, at, 6);

  console.log('');
  console.log(`  LIVE NOW (start <= now <= end): ${live.length}`);
  for (const e of live) {
    console.log(`     ${e.theStartTime} -> ${e.theEndTime || '(4h window)'}   ${e.title}`);
    console.log(`        ${e.venue_name || 'TBA'}${e.theIsRecurring ? '   (recurring)' : ''}`);
  }

  console.log('');
  console.log(`  STARTING SOON (the next 6 hours): ${soon.length}`);
  for (const e of soon) {
    console.log(`     ${e.theStartTime}   ${e.title}`);
  }
  console.log('');
  console.log('='.repeat(78));
  console.log('');
}

main().catch((e) => {
  console.error('  THE PROBE FAILED:', e);
  process.exit(2);
});
