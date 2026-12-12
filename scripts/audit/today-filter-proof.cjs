/**
 * THE TODAY FILTER, AGAINST THE REAL DATA.
 *
 * The expectation:
 *
 *   ON SATURDAY, "TODAY" SHOWS:
 *     Nasser Bin Hamad: Al-Hidd SC v Malkiya
 *     Nasser Bin Hamad: Sitra SC v Manama SC
 *     Winter Village Returns to The Avenues
 *     Farmers' Market            (Saturdays)
 *     Isa Al Kabeer Exhibition
 *
 *   AND THESE FIVE MUST DISAPPEAR:
 *     Friday Brunch at Wembley
 *     Tiki Brunch
 *     Friday - Cielo Oriental
 *     Live Jazz at Belle
 *     The Drunch Society
 *
 * The recurrence DATA is correct, verified in production, convention
 * 0=Sunday:
 *     Live Jazz at Belle       byDay [3] Wednesday
 *     Friday - Cielo Oriental  byDay [5] Friday
 *     Tiki Brunch              byDay [5] Friday
 *     Friday Brunch Wembley    byDay [5] Friday
 *     The Drunch Society       byDay [4] Thursday
 *     Winter Village           frequency daily, byDay [] - correctly today
 *
 * So this applies the SHARED predicate - the one the homepage uses -
 * to the real rows and reports which events it keeps.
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

const BASE = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };

async function fetchAll(theQuery) {
  const theRows = [];
  for (let o = 0; ; o += 1000) {
    const r = await fetch(
      `${BASE}/rest/v1/events?${theQuery}&limit=1000&offset=${o}`,
      { headers: H }
    );
    if (!r.ok) return null;
    const theBatch = await r.json();
    if (!Array.isArray(theBatch)) return null;
    theRows.push(...theBatch);
    if (theBatch.length < 1000) break;
  }
  return theRows;
}

(async () => {
  /* THE SHARED PREDICATE, loaded from the app's own module. */
  const { occursOnDate, hasEnded } = await import(
    path.join(ROOT, 'src/lib/events/live-events.ts')
  );

  const theRows = await fetchAll(
    'select=id,title,slug,date,time,start_date,end_date,start_time,end_time,starts_at,end_at,is_recurring,recurrence_pattern,status,is_active,is_hidden,country,venue_name'
  );
  if (!theRows) {
    console.log('  the query failed');
    return;
  }
  console.log(`  the rows: ${theRows.length}\n`);

  const THE_NOW = new Date();
  const theToday = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bahrain',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(THE_NOW);
  const theDayOfWeek = new Date(theToday + 'T12:00:00Z').getUTCDay();
  const theDayName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][
    theDayOfWeek
  ];

  console.log(`  the today (Bahrain): ${theToday}  a ${theDayName}\n`);

  /* THE SAME SET THE LISTING SEES. */
  const theVisible = theRows.filter(
    (x) =>
      x.status === 'published' &&
      x.is_hidden === false &&
      x.country === 'Bahrain' &&
      x.end_at &&
      x.end_at > THE_NOW.toISOString()
  );
  console.log(`  the rows the listing receives: ${theVisible.length}\n`);

  /* THE OLD BEHAVIOUR: a plain date-range overlap. */
  const theOldKept = theVisible.filter((x) => {
    const theStart = x.start_date || x.date;
    const theEnd = x.end_date || theStart;
    if (!theStart) return true;
    return theStart <= theToday && theEnd >= theToday;
  });

  /* THE NEW BEHAVIOUR: the shared occurrence predicate. */
  const theNewKept = theVisible.filter((x) => {
    const theStart = x.start_date || x.date;
    const theEnd = x.end_date || theStart;
    if (!theStart) return true;
    if (hasEnded(x, THE_NOW)) return false;
    return occursOnDate(
      {
        date: x.date,
        start_date: x.start_date,
        end_date: x.end_date,
        is_recurring: x.is_recurring,
        recurrence_pattern: x.recurrence_pattern,
      },
      theToday
    );
  });

  console.log('  === THE COMPARISON ===');
  console.log(`    the OLD filter (a date-range overlap): ${theOldKept.length} events`);
  console.log(`    the NEW filter (the shared occurrence): ${theNewKept.length} events`);
  console.log('');

  /* THE NAMED EXPECTATIONS. */
  const MUST_SHOW = [
    'Al-Hidd SC v Malkiya',
    'Sitra SC v Manama SC',
    'Winter Village Returns to The Avenues',
    'Farmers',
    'Isa Al Kabeer Exhibition',
  ];
  const MUST_HIDE = [
    'Friday Brunch at Wembley',
    'Tiki Brunch',
    'Friday - Cielo Oriental',
    'Live Jazz at Belle',
    'The Drunch Society',
  ];

  const theNewTitles = theNewKept.map((x) => x.title);
  const theOldTitles = theOldKept.map((x) => x.title);

  console.log('  === THE FIVE THAT MUST SHOW ===');
  for (const theTitle of MUST_SHOW) {
    const theOld = theOldTitles.some((t) => t.includes(theTitle));
    const theNew = theNewTitles.some((t) => t.includes(theTitle));
    console.log(
      `    ${theNew ? 'SHOWN  ' : 'MISSING'}  (the old filter: ${theOld ? 'shown' : 'hidden'})  ${theTitle}`
    );
  }
  console.log('');

  console.log('  === THE FIVE THAT MUST DISAPPEAR ===');
  for (const theTitle of MUST_HIDE) {
    const theOld = theOldTitles.some((t) => t.includes(theTitle));
    const theNew = theNewTitles.some((t) => t.includes(theTitle));
    console.log(
      `    ${theNew ? 'STILL SHOWING <<<<' : 'GONE     '}  (the old filter: ${theOld ? 'shown' : 'hidden'})  ${theTitle}`
    );
  }
  console.log('');

  /* THE RULE OF EACH NAMED EVENT, TO SHOW WHY. */
  console.log('  === THE RECURRENCE RULE OF EACH NAMED EVENT ===');
  for (const theTitle of [...MUST_SHOW, ...MUST_HIDE]) {
    const x = theVisible.find((r) => (r.title || '').includes(theTitle));
    if (!x) {
      console.log(`    ${theTitle}: NOT IN THE VISIBLE SET`);
      continue;
    }
    console.log(
      `    ${theTitle}\n       the start_date ${x.start_date}  the end_date ${x.end_date}  the is_recurring ${x.is_recurring}\n       the rule: ${JSON.stringify(x.recurrence_pattern)}`
    );
  }
})();
