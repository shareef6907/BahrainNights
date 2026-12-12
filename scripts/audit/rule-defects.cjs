/**
 * THE RULE DEFECTS IN THE REAL DATA.
 *
 * Runs the app's own validator over every stored rule and reports:
 *
 *   - how many rows have a defect
 *   - which rows they are
 *   - the SQL to correct them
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

(async () => {
  const { validateStoredRules } = await import(
    path.join(ROOT, 'src/lib/events/recurrence.ts')
  );

  const theRows = [];
  for (let o = 0; ; o += 1000) {
    const r = await fetch(
      `${BASE}/rest/v1/events?select=id,title,slug,start_date,end_date,recurrence_pattern,is_recurring,status,is_hidden,country,end_at&limit=1000&offset=${o}`,
      { headers: H }
    );
    const b = await r.json();
    if (!Array.isArray(b)) break;
    theRows.push(...b);
    if (b.length < 1000) break;
  }

  const withRules = theRows.filter((x) => x.recurrence_pattern);
  console.log(`  the rows: ${theRows.length}`);
  console.log(`  the rows with a recurrence_pattern: ${withRules.length}`);
  console.log('');

  const theDefects = validateStoredRules(
    withRules.map((x) => ({
      theId: x.id,
      theTitle: x.title,
      thePattern: x.recurrence_pattern,
    }))
  );

  console.log(`  === THE ROWS WITH A DEFECT: ${theDefects.length} ===`);
  theDefects.forEach((d) => {
    console.log(`    --- ${String(d.theTitle).slice(0, 60)}`);
    console.log(`        the id: ${d.theId}`);
    d.theDefects.forEach((theDefect) => {
      console.log(`        the defect: ${theDefect.theCode}`);
      console.log(`        ${theDefect.theMessage}`);
    });
    const theRow = theRows.find((x) => x.id === d.theId);
    console.log(`        the current rule: ${theRow.recurrence_pattern}`);
    console.log(`        the start_date: ${theRow.start_date}  the end_date: ${theRow.end_date}`);
    console.log(`        the status: ${theRow.status}  the is_hidden: ${theRow.is_hidden}  the country: ${theRow.country}`);
    console.log('');
  });

  /* THE SQL. */
  console.log('  === THE SQL TO CORRECT THEM ===');
  console.log('');
  console.log('  -- FIRST: SEE THEM. Run this and read the output before changing anything.');
  console.log(`  SELECT id, title, start_date, end_date, recurrence_pattern`);
  console.log(`    FROM events`);
  console.log(`   WHERE recurrence_pattern IS NOT NULL`);
  console.log(`     AND recurrence_pattern::json->>'frequency' = 'weekly'`);
  console.log(`     AND jsonb_array_length(recurrence_pattern::json->'byDay') = 0;`);
  console.log('');
  console.log('  -- THEN: THE FIX, for the rows you have checked.');
  console.log('  --');
  console.log('  -- Replace the rule with the REAL day. The day numbers are 1-7 with');
  console.log('  -- Sunday = 7, matching what the app uses. Find the day from the');
  console.log('  -- source, or from the event\'s own start_date when it falls on one.');
  console.log('  --');
  console.log('  -- BELOW IS THE EXAMPLE for MAQAM - Muharraq Nights. CHECK IT against');
  console.log('  -- the source before running it: 2026-12-03 was a THURSDAY, so a');
  console.log('  -- Thursday rule is byDay [4]. If the event really is on another day,');
  console.log('  -- change the number.');
  console.log('  --');
  console.log('  -- 1 = Monday, 2 = Tuesday, 3 = Wednesday, 4 = Thursday,');
  console.log('  -- 5 = Friday, 6 = Saturday, 7 = Sunday');
  console.log(`  UPDATE events`);
  console.log(`     SET recurrence_pattern = jsonb_set(`);
  console.log(`           recurrence_pattern::jsonb,`);
  console.log(`           '{byDay}',`);
  console.log(`           '[4]'::jsonb`);
  console.log(`         )::text`);
  console.log(`   WHERE id = '` + (theDefects[0]?.theId || 'THE-ID') + `';`);
  console.log('');
  console.log('  -- If an event really IS every day, the frequency is wrong instead:');
  console.log(`  UPDATE events`);
  console.log(`     SET recurrence_pattern = jsonb_set(`);
  console.log(`           recurrence_pattern::jsonb,`);
  console.log(`           '{frequency}',`);
  console.log(`           '"daily"'::jsonb`);
  console.log(`         )::text`);
  console.log(`   WHERE id = '` + (theDefects[0]?.theId || 'THE-ID') + `';`);
  console.log('');
  console.log('  -- AND: the weekly rules with a byDay outside 1-7, if any.');
  console.log(`  SELECT id, title, recurrence_pattern`);
  console.log(`    FROM events`);
  console.log(`   WHERE recurrence_pattern IS NOT NULL`);
  console.log(`     AND recurrence_pattern::json->>'frequency' = 'weekly'`);
  console.log(`     AND EXISTS (`);
  console.log(`       SELECT 1 FROM jsonb_array_elements_text(recurrence_pattern::json->'byDay') AS d`);
  console.log(`        WHERE d::int < 1 OR d::int > 7`);
  console.log(`     );`);
})();
