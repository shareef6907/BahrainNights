/**
 * THE GROUND TRUTH FROM THE SOURCE.
 *
 * The Isentie event is the one that was wrong: Platinumlist says Fri
 * 11 Dec, doors 18:00, start 21:00, and it ENDED. We stored date
 * 2026-12-12 with time 18:00.
 *
 * Two errors in one row:
 *   a. the date came from the END of the event, not the start
 *   b. it captured the DOORS time as the start time
 *
 * This walks the live feed and prints EVERY field the API gives for
 * that event, so the two derivations can be compared with what we
 * stored.
 */
const fs = require('fs');
const path = require('path');

const ROOT = '/Users/cheypunova/repos/BahrainNights';

const env = {};
for (const line of fs
  .readFileSync(path.join(ROOT, '.env.local'), 'utf8')
  .split('\n')) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1);
  }
  env[m[1]] = v;
}

const API_KEY =
  env.PLATINUMLIST_API_KEY || env.NEXT_PUBLIC_PLATINUMLIST_API_KEY;
const BASE =
  env.PLATINUMLIST_API_BASE || 'https://app.platinumlist.com/api';

if (!API_KEY) {
  console.log('  no PLATINUMLIST_API_KEY in .env.local');
  process.exit(0);
}

function theBahrain(theUnix) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bahrain',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(theUnix * 1000));
}

(async () => {
  let page = 1;
  let hasMore = true;
  const theFound = [];

  while (hasMore && page <= 40) {
    const url = `${BASE}/events?page=${page}&per_page=50&scope=affiliate.show.events&include=price`;
    const r = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Api-Key': API_KEY,
        price_scope: 'price',
      },
    });
    if (!r.ok) {
      console.log(`  page ${page} -> HTTP ${r.status}`);
      break;
    }
    const body = await r.json();
    const rows = body?.data || [];
    rows.forEach((e) => {
      if (/isentie/i.test(e.title || '') || /emergency records/i.test(e.title || '')) {
        theFound.push(e);
      }
    });
    hasMore = !!body?.meta?.next_page || rows.length === 50;
    if (theFound.length && !hasMore) break;
    if (!rows.length) break;
    page++;
  }

  console.log(`  the feed was walked to page ${page}`);
  console.log(`  the Isentie matches: ${theFound.length}\n`);

  for (const e of theFound) {
    console.log(`  --- ${e.title}`);
    console.log(`      the id           : ${e.id}`);
    console.log(`      the start (unix) : ${e.start}  ->  ${theBahrain(e.start)} Bahrain`);
    console.log(`      the end (unix)   : ${e.end}  ->  ${e.end ? theBahrain(e.end) : '(none)'} Bahrain`);
    console.log(`      the timezone     : ${e.timezone}`);
    console.log('');

    /* EVERY field, so nothing the API offers is missed */
    console.log('      EVERY FIELD THE API GIVES:');
    for (const k of Object.keys(e).sort()) {
      const v = e[k];
      if (v === null || v === undefined) continue;
      if (typeof v === 'object') {
        console.log(`        ${k}: ${JSON.stringify(v).slice(0, 200)}`);
      } else {
        console.log(`        ${k}: ${String(v).slice(0, 110)}`);
      }
    }
    console.log('');

    /*
     * THE TWO DERIVATIONS, COMPARED.
     *
     * What we stored: date 2026-12-12, time 18:00.
     */
    console.log('      THE COMPARISON:');
    console.log(`        the start's date : ${theBahrain(e.start).split('T')[0]}`);
    console.log(`        the end's date   : ${e.end ? theBahrain(e.end).split('T')[0] : '(none)'}`);
    console.log(`        the start's time : ${theBahrain(e.start).split('T')[1]}`);
    console.log(`        the end's time   : ${e.end ? theBahrain(e.end).split('T')[1] : '(none)'}`);
    console.log(`        we stored        : date 2026-12-12, time 18:00`);
  }
})();
