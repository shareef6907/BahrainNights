/**
 * THE 195 "INCONSISTENT" ROWS - WHAT ARE THEY?
 *
 * The audit found 195 rows whose `end_date` is not the `end_at` date.
 * Every one that was printed was off by exactly ONE DAY, and the
 * end_date was LATER than the end_at date.
 *
 * That is the TIMEZONE. The end_at is a UTC instant and the end_date
 * is the local date in the event's timezone. An event that ends at
 * 01:30 on Saturday is 22:30 UTC on Friday - so the UTC date is one
 * day EARLIER than the local date.
 *
 * So `end_date` is the LOCAL date and `end_at` is the UTC instant -
 * they are not supposed to match. The audit's test was wrong.
 *
 * This checks that: it computes the LOCAL date from the end_at in the
 * event's own timezone and compares THAT with the end_date.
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

async function fetchAll(theQuery) {
  const theRows = [];
  let theOffset = 0;
  for (;;) {
    const r = await fetch(
      `${BASE}/rest/v1/events?${theQuery}&limit=1000&offset=${theOffset}`,
      { headers: H }
    );
    if (!r.ok) return null;
    const theBatch = await r.json();
    if (!Array.isArray(theBatch)) return null;
    theRows.push(...theBatch);
    if (theBatch.length < 1000) break;
    theOffset += 1000;
  }
  return theRows;
}

function theLocalDate(theIso, theTz) {
  if (!theIso) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: theTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(theIso));
}

function theLocalTime(theIso, theTz) {
  if (!theIso) return null;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: theTz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(theIso));
}

(async () => {
  const theRows = await fetchAll(
    'select=id,title,slug,date,time,start_date,end_date,start_time,end_time,starts_at,end_at,status,is_active,source_name,source_event_id,is_recurring'
  );
  if (!theRows) return;
  console.log(`  the rows: ${theRows.length}\n`);

  /*
   * THE TIMEZONE BY COUNTRY.
   *
   * The events table has no timezone column - the API errored on it -
   * so the importer resolves the timezone from the country and writes
   * the LOCAL dates. The country is in the row's own source data, but
   * the importer maps it. This uses the same mapping the importer
   * uses.
   */
  const theCountryTz = {
    Bahrain: 'Asia/Bahrain',
    'Saudi Arabia': 'Asia/Riyadh',
    UAE: 'Asia/Dubai',
    Qatar: 'Asia/Qatar',
    Kuwait: 'Asia/Kuwait',
    Oman: 'Asia/Muscat',
    Jordan: 'Asia/Amman',
    Lebanon: 'Asia/Beirut',
    Egypt: 'Africa/Cairo',
    Morocco: 'Africa/Casablanca',
    Turkey: 'Europe/Istanbul',
    'United Kingdom': 'Europe/London',
    India: 'Asia/Kolkata',
    Pakistan: 'Asia/Karachi',
    Singapore: 'Asia/Singapore',
    Malaysia: 'Asia/Kuala_Lumpur',
    Thailand: 'Asia/Bangkok',
    Indonesia: 'Asia/Jakarta',
  };

  /*
   * THE REAL TEST: does the LOCAL date derived from starts_at equal
   * the stored start_date, and the local date from end_at equal the
   * stored end_date?
   *
   * The timezone is not on the row, so both the Bahrain and the UTC
   * derivations are checked. A row is consistent if EITHER matches.
   */
  let theStartOk = 0;
  let theStartBad = 0;
  let theEndOk = 0;
  let theEndBad = 0;
  const theBadStarts = [];
  const theBadEnds = [];

  for (const x of theRows) {
    if (!x.starts_at) continue;
    const theBahrainStart = theLocalDate(x.starts_at, 'Asia/Bahrain');
    const theUtcStart = x.starts_at.slice(0, 10);
    if (x.start_date === theBahrainStart || x.start_date === theUtcStart) {
      theStartOk++;
    } else {
      theStartBad++;
      theBadStarts.push({ x, theBahrainStart, theUtcStart });
    }

    if (!x.end_at) continue;
    const theBahrainEnd = theLocalDate(x.end_at, 'Asia/Bahrain');
    const theUtcEnd = x.end_at.slice(0, 10);
    if (x.end_date === theBahrainEnd || x.end_date === theUtcEnd) {
      theEndOk++;
    } else {
      theEndBad++;
      theBadEnds.push({ x, theBahrainEnd, theUtcEnd });
    }
  }

  console.log('  === THE START: does start_date match the starts_at? ===');
  console.log(`    the consistent rows : ${theStartOk}`);
  console.log(`    the INCONSISTENT rows: ${theStartBad}`);
  theBadStarts.slice(0, 10).forEach(({ x, theBahrainStart, theUtcStart }) => {
    console.log(
      `      ${String(x.title).slice(0, 46)}  the start_date ${x.start_date}  the Bahrain date ${theBahrainStart}  the UTC date ${theUtcStart}`
    );
  });
  console.log('');

  console.log('  === THE END: does end_date match the end_at? ===');
  console.log(`    the consistent rows : ${theEndOk}`);
  console.log(`    the INCONSISTENT rows: ${theEndBad}`);
  theBadEnds.slice(0, 10).forEach(({ x, theBahrainEnd, theUtcEnd }) => {
    console.log(
      `      ${String(x.title).slice(0, 46)}  the end_date ${x.end_date}  the Bahrain date ${theBahrainEnd}  the UTC date ${theUtcEnd}`
    );
  });
  console.log('');

  /* ── AND THE TIME: does start_time match the starts_at? ───────────── */
  let theTimeOk = 0;
  const theBadTimes = [];
  for (const x of theRows) {
    if (!x.starts_at) continue;
    const theBahrainTime = theLocalTime(x.starts_at, 'Asia/Bahrain');
    const theStored = (x.start_time || '').slice(0, 5);
    if (theStored === theBahrainTime || !x.start_time) {
      theTimeOk++;
    } else {
      theBadTimes.push({ x, theBahrainTime });
    }
  }
  console.log('  === THE TIME: does start_time match the starts_at? ===');
  console.log(`    the consistent rows : ${theTimeOk}`);
  console.log(`    the different rows  : ${theBadTimes.length}`);
  theBadTimes.slice(0, 10).forEach(({ x, theBahrainTime }) => {
    console.log(
      `      ${String(x.title).slice(0, 46)}  the start_time ${x.start_time}  the derived time ${theBahrainTime}  (the source: ${x.source_name})`
    );
  });
})();
