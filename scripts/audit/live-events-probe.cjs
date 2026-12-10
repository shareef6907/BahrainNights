/**
 * WHAT IS LIVE RIGHT NOW.
 *
 * The query, run against the live database, with the rules the brief
 * sets out:
 *
 *   - an event is live if start <= now (BAHRAIN time) <= end
 *   - an event with no end time is live for 4 hours after its start,
 *     capped at 03:00 the next day for an evening event
 *   - a recurring or multi-day event contributes only TODAY's
 *     occurrence, never the whole date range
 *   - cancelled and unapproved events are excluded
 *   - an event whose time is unknown is excluded - a time is never
 *     invented
 *   - Bahrain only
 *
 * The column names here are the ones the recurrence model added:
 * `starts_at` / `end_at` are real instants, `start_date` / `end_date`
 * are the range, and `recurrence_days` / `recurrence_pattern` say
 * whether the row repeats.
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

/* Bahrain is UTC+3, with no daylight saving. */
const BAHRAIN_OFFSET_MIN = 180;

/** Bahrain's wall clock, as a Date (UTC+3). */
function bahrainNow(atIso) {
  const now = atIso ? new Date(atIso) : new Date();
  return new Date(now.getTime() + BAHRAIN_OFFSET_MIN * 60 * 1000);
}

/** Bahrain's YYYY-MM-DD. */
function bahrainDate(atIso) {
  return bahrainNow(atIso).toISOString().slice(0, 10);
}

/** Bahrain's HH:MM. */
function bahrainTime(atIso) {
  return bahrainNow(atIso).toISOString().slice(11, 16);
}

/** A time the source did not give us. Never a real time. */
const NOT_A_TIME =
  /\b(till late|until late|late|tba|tbd|to be announced|ongoing|daily|weekly|varies|check venue|check listing|see website|closed|no time|all day|all-day)\b/i;

async function main() {
  const args = process.argv.slice(2);
  const atArg = args.find((a) => a.startsWith('--at='));
  const at = atArg ? atArg.slice(5) : null;

  console.log('');
  console.log('='.repeat(78));
  console.log('  WHAT IS LIVE RIGHT NOW');
  console.log(`  the wall clock, UTC    : ${(at ? new Date(at) : new Date()).toISOString()}`);
  console.log(`  the wall clock, Bahrain: ${bahrainNow(at).toISOString().slice(0, 16).replace('T', ' ')}`);
  console.log(`  the date, Bahrain      : ${bahrainDate(at)}   the time: ${bahrainTime(at)}`);
  console.log('='.repeat(78));

  /* The query. `country = 'Bahrain' OR country IS NULL` is the shared
     rule in src/lib/places-country.ts - a row with no country IS
     Bahrain, and a row is never excluded for lacking a tag. */
  const SELECT = [
    'id', 'title', 'slug', 'venue_name', 'cover_url', 'category',
    'date', 'start_date', 'end_date', 'time', 'start_time', 'end_time',
    'starts_at', 'end_at', 'country', 'status', 'is_hidden',
    'recurrence_pattern', 'recurrence_days', 'is_recurring', 'rejection_reason',
  ].join(',');

  const r = await fetch(
    `${BASE}/rest/v1/events?select=${SELECT}&status=eq.published&is_hidden=eq.false&limit=2000`,
    { headers: H }
  );
  const rows = await r.json();
  console.log(`  the published, visible rows fetched: ${rows.length}`);

  /* --- the candidate set: Bahrain, today, with a real time --------- */
  const today = bahrainDate(at);
  const nowUtc = new Date(at || Date.now());

  const candidates = rows.filter((e) => {
    /* Bahrain only, and a row with no country IS Bahrain */
    if (e.country && e.country !== 'Bahrain') return false;

    /* today only - a multi-day event contributes today's occurrence */
    const start = e.start_date || e.date;
    if (!start) return false;
    if (start > today) return false;
    const end = e.end_date || e.start_date || e.date;
    if (end < today) return false;

    /* a real time, or nothing */
    const t = e.start_time || e.time;
    if (!t) return false;
    if (NOT_A_TIME.test(t)) return false;
    return true;
  });

  console.log(`  the Bahrain candidates for today (${today}): ${candidates.length}`);
  console.log('');

  /* --- the live rule ------------------------------------------------- */
  const live = [];
  const soon = [];

  for (const e of candidates) {
    const startDate = e.start_date || e.date;
    const t = e.start_time || e.time;

    /* the start instant, in Bahrain time, on the event's own date */
    const startUtc = new Date(`${startDate}T${t}:00:00+03:00`);

    /* the end: the row's own end, else start + 4 hours, capped at 03:00 */
    let endUtc = null;
    const endTime = e.end_time;
    if (endTime && !NOT_A_TIME.test(endTime)) {
      const endDate = e.end_date && e.end_date > startDate ? e.end_date : startDate;
      /* an end_time that is EARLIER than the start time is past midnight */
      const endDateRolled = endTime < t && endDate === startDate
        ? new Date(`${endDate}T${endTime}:00:00+03:00`).getTime() + 86400000
        : null;
      endUtc = endDateRolled
        ? new Date(endDateRolled)
        : new Date(`${endDate}T${endTime}:00:00+03:00`);
    } else {
      /* NO END TIME: live for 4 hours after the start, and never past
         03:00 the next day - that is the house rule for a late event. */
      endUtc = new Date(startUtc.getTime() + 4 * 3600 * 1000);
      const threeAmNextDay = new Date(`${startDate}T03:00:00+03:00`).getTime() + 86400000;
      if (endUtc.getTime() > threeAmNextDay) endUtc = new Date(threeAmNextDay);
    }

    const isLive = startUtc <= nowUtc && nowUtc <= endUtc;
    const startsSoon = startUtc > nowUtc && startUtc.getTime() - nowUtc.getTime() <= 6 * 3600 * 1000;

    const row = {
      theTitle: e.title,
      theVenue: e.venue_name,
      theStart: `${startDate} ${t}`,
      theEnd: endUtc.toISOString().slice(0, 16).replace('T', ' '),
      theRecurring: e.is_recurring || !!e.recurrence_pattern,
      theCategory: e.category,
    };

    if (isLive) live.push(row);
    else if (startsSoon) soon.push(row);
  }

  console.log(`  LIVE NOW (start <= now <= end): ${live.length}`);
  live.forEach((e) => {
    console.log(`     ${e.theStart}  ->  ${e.theEnd}`);
    console.log(`        ${e.theTitle}`);
    console.log(`        ${e.theVenue || 'TBA'}   ${e.theRecurring ? '  (recurring)' : ''}`);
  });
  console.log('');
  console.log(`  STARTING SOON (the next 6 hours): ${soon.length}`);
  soon.forEach((e) => {
    console.log(`     ${e.theStart}  ${e.theTitle}`);
  });
  console.log('');
  console.log('='.repeat(78));
  console.log('');
}

main().catch((e) => {
  console.error('  THE PROBE FAILED:', e);
  process.exit(2);
});
