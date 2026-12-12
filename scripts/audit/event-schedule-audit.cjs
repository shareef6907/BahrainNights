/**
 * HOW MANY ROWS ARE AFFECTED?
 *
 * The claim was that the importer writes the END's date and the DOORS
 * time. The row I checked says otherwise:
 *
 *     the date       : 2026-12-11     <- the START date
 *     the time       : 18:00           <- the DOORS time
 *     the starts_at  : 2026-12-11T15:00:00+00:00  = 18:00 Bahrain
 *     the end_at     : 2026-12-11T22:30:00+00:00  = 01:30 Bahrain on the 12th
 *
 * So the date is right and the TIME is the doors time. Whether the
 * time is "wrong" depends on what Platinumlist says the start is -
 * and that cannot be checked without the API key, which is a
 * Vercel/GitHub secret and not on this machine.
 *
 * What CAN be checked, and is what matters for the BUG:
 *
 *   1. HOW MANY rows have a start_time that is EARLIER than the
 *      event's actual start - i.e. how many were captured from a
 *      "doors" field. That needs the source, so it cannot be done
 *      from the database alone.
 *
 *   2. HOW MANY rows have a schedule that is INTERNALLY INCONSISTENT -
 *      a start_date that does not match the starts_at, an end_date
 *      that does not match the end_at, a start_time later than the
 *      end_time. Those are all checkable, and they are the rows
 *      that would show a finished event as live.
 *
 *   3. HOW MANY FINISHED rows are currently PUBLISHED and VISIBLE.
 *      That is the actual harm, and it is what the guard must stop.
 */
const fs = require('fs');

const env = {};
for (const line of fs
  .readFileSync('/Users/cheypunova/repos/BahrainNights/.env.local', 'utf8')
  .split('\n')) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1);
  }
  env[m[1]] = v;
}

const BASE = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };

const THE_NOW = new Date();
console.log('  the now:', THE_NOW.toISOString());
console.log('');

async function fetchAll(theQuery) {
  const theRows = [];
  let theOffset = 0;
  const theSize = 1000;
  for (;;) {
    const r = await fetch(
      `${BASE}/rest/v1/events?${theQuery}&limit=${theSize}&offset=${theOffset}`,
      { headers: H }
    );
    if (!r.ok) {
      console.log('  the query failed: HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
      return null;
    }
    const theBatch = await r.json();
    if (!Array.isArray(theBatch)) return null;
    theRows.push(...theBatch);
    if (theBatch.length < theSize) break;
    theOffset += theSize;
  }
  return theRows;
}

(async () => {
  const theRows = await fetchAll(
    'select=id,title,slug,date,time,start_date,end_date,start_time,end_time,starts_at,end_at,is_recurring,recurrence_pattern,status,is_active,source_name,source_event_id'
  );
  if (!theRows) return;

  console.log(`  the rows in events: ${theRows.length}`);
  console.log('');

  /* ── 1. THE INTERNALLY INCONSISTENT ROWS ───────────────────────────── */
  const theInconsistent = [];
  for (const x of theRows) {
    const theProblems = [];
    if (x.starts_at && x.start_date && x.starts_at.slice(0, 10) !== x.start_date) {
      theProblems.push(`the start_date ${x.start_date} is not the starts_at date ${x.starts_at.slice(0, 10)}`);
    }
    if (x.end_at && x.end_date && x.end_at.slice(0, 10) !== x.end_date) {
      theProblems.push(`the end_date ${x.end_date} is not the end_at date ${x.end_at.slice(0, 10)}`);
    }
    if (x.start_time && x.end_time && x.start_time > x.end_time) {
      /* only a problem when the event does NOT run past midnight */
      if (x.start_date === x.end_date) {
        theProblems.push(`the start_time ${x.start_time} is after the end_time ${x.end_time} on the same day`);
      }
    }
    if (x.start_date && x.end_date && x.end_date < x.start_date) {
      theProblems.push(`the end_date ${x.end_date} is before the start_date ${x.start_date}`);
    }
    if (theProblems.length) theInconsistent.push({ x, theProblems });
  }

  console.log(`  === 1. THE INTERNALLY INCONSISTENT ROWS: ${theInconsistent.length} ===`);
  theInconsistent.slice(0, 12).forEach(({ x, theProblems }) => {
    console.log(`    --- ${String(x.title).slice(0, 54)}`);
    theProblems.forEach((p) => console.log(`         ${p}`));
  });
  console.log('');

  /* ── 2. THE FINISHED BUT STILL VISIBLE ROWS ────────────────────────── */
  const theNow = THE_NOW.toISOString();
  const theFinishedVisible = theRows.filter(
    (x) =>
      x.status === 'published' &&
      x.is_active === true &&
      x.end_at &&
      x.end_at < theNow
  );
  console.log(`  === 2. FINISHED BUT STILL PUBLISHED AND ACTIVE: ${theFinishedVisible.length} ===`);
  theFinishedVisible.slice(0, 14).forEach((x) => {
    console.log(
      `    ${x.end_at}  ${String(x.title).slice(0, 54)}  (the source: ${x.source_name || '?'})`
    );
  });
  console.log('');

  /* ── 3. THE FINISHED-BUT-NOT-HIDDEN, GROUPED ───────────────────────── */
  const thePublishedFinished = theRows.filter(
    (x) => x.status === 'published' && x.is_active === true && x.end_at && x.end_at < theNow
  );
  console.log(`  === 3. THE SAME, WITH THE IS_HIDDEN FLAG ===`);
  console.log(`    the rows: ${thePublishedFinished.length}`);
  console.log('');

  /* ── 4. THE DATE/TIME vs THE STARTS_AT SPREAD ──────────────────────── */
  console.log('  === 4. HOW MANY ROWS HAVE A start_date THAT IS THE END\'S DATE? ===');
  const theEndDateUsed = theRows.filter(
    (x) => x.end_at && x.start_date && x.end_at.slice(0, 10) !== x.start_date && x.date === x.end_at.slice(0, 10)
  );
  console.log(`    the rows: ${theEndDateUsed.length}`);
  theEndDateUsed.slice(0, 8).forEach((x) =>
    console.log(`      ${x.title}  the date ${x.date} = the end_at date`)
  );
  console.log('');

  /* ── 5. THE LATE-NIGHT EVENTS, WHERE THE END IS A DAY LATER ────────── */
  const theLateNight = theRows.filter(
    (x) => x.start_date && x.end_date && x.end_date !== x.start_date
  );
  console.log(`  === 5. THE LATE-NIGHT EVENTS (the end_date is a day later): ${theLateNight.length} ===`);
  const theLateProblems = theLateNight.filter(
    (x) => x.start_date && x.date !== x.start_date
  );
  console.log(`    the rows whose 'date' is NOT the start_date: ${theLateProblems.length}`);
  theLateProblems.slice(0, 8).forEach((x) =>
    console.log(
      `      ${String(x.title).slice(0, 48)}  the date ${x.date}  the start_date ${x.start_date}  the end_date ${x.end_date}`
    )
  );
})();
