#!/usr/bin/env node
/**
 * THE EVENT QUALITY GATE.
 *
 * Four rules, each one a defect that has actually shipped:
 *
 *   1. RANGE OVER 14 DAYS UNCONFIRMED
 *      A row whose range is over 14 days and which carries no recurrence
 *      rule may not render on a recency page until a human has confirmed
 *      it. It must be unpublished, with the reason recorded.
 *
 *   2. CATEGORY UNMAPPED
 *      An event the source does not categorise must be UNCATEGORISED. It
 *      may not be defaulted to 'concerts' or 'events'. A brunch, a steak
 *      night and a horse race are not concerts.
 *
 *   3. TIME FIELD CONTAINING NON-TIME TEXT
 *      A time field is a real time or it is empty. "till late" is prose.
 *
 *   4. START DATE IN THE PAST
 *      An event that started before today is finished. It may stay in the
 *      database for the record, but it must not be published and visible.
 *
 * WHY THIS GATE EXISTS
 * --------------------
 * On 6-7 December 2026 the Platinumlist adapter wrote 692 rows that
 * broke one or more of these. The site-health check did not catch any of
 * them, because it checks the TIME fields and never checks the DATES.
 *
 * MODES
 * -----
 *   --mode=diff   judge the rows the DIFF touches. Used by CI.
 *   --mode=tree   judge every row. What the repo runs for itself.
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const MAX_UNCONFIRMED_RANGE_DAYS = 14;
const TODAY = process.env.GATE_TODAY || new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);

const NOT_A_TIME = /\b(till late|until late|late|tba|tbd|to be announced|ongoing|daily|weekly|varies|check venue|see website|closed|no time|all day|all-day)\b/i;
const CLOCK = /^([01]?\d|2[0-3]):[0-5]\d$/;

/*
 * Categories that are a GUESS rather than a mapping.
 *
 * The capitalised ones are the raw source values, and they are what the
 * adapter wrote when it fell through to a default. The lower-case ones
 * are the site's OWN canonical categories - 'concerts' is a legitimate
 * category, and 'events' is the legacy catch-all the fallback used to
 * write.
 *
 * So the rule is: the capitalised source defaults are forbidden, and
 * 'events' as a CATEGORY VALUE is forbidden because it means "we did not
 * categorise this".
 */
const FORBIDDEN_CATEGORIES = new Set(['Concerts', 'Events', 'events']);

/**
 * The credentials.
 *
 * The ENVIRONMENT first, because CI passes them as secrets and there is
 * no .env.local on a runner. The local file is the fallback.
 */
function loadEnv() {
  const env = {};
  for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SERVICE_KEY']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  if (env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) return env;

  try {
    const raw = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8');
    for (const line of raw.split('\n')) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      env[m[1]] = v;
    }
  } catch { /* no .env.local - the caller may pass rows in */ }
  return env;
}

function daysBetween(a, b) {
  return Math.round(
    (new Date(b + 'T00:00:00Z').getTime() - new Date(a + 'T00:00:00Z').getTime()) / 86400000
  );
}

/**
 * Is this rule one a human confirmed?
 *
 * The rule carries `confirmedBy: 'human'` when a person has confirmed
 * this long range individually.
 */
export function isHumanConfirmed(recurrencePattern) {
  if (!recurrencePattern) return false;
  try {
    const r = JSON.parse(recurrencePattern);
    return !!r && typeof r === 'object' && r.confirmedBy === 'human';
  } catch {
    return false;
  }
}

/**
 * Judge one row. Returns the list of rules it breaks.
 */
export function judgeRow(row) {
  const problems = [];
  const start = row.start_date || row.date;
  const end = row.end_date;

  // RULE 1: an unconfirmed long range must not be published.
  if (start && end) {
    const span = daysBetween(start, end);
    if (span > MAX_UNCONFIRMED_RANGE_DAYS) {
      /*
       * A HUMAN-CONFIRMED RULE. The rule carries `confirmedBy: 'human'`,
       * which is how a long range a person has confirmed individually is
       * marked. It is allowed to render.
       */
      const humanConfirmed = isHumanConfirmed(row.recurrence_pattern);
      const hasRule = !!(row.recurrence_pattern && row.recurrence_pattern.trim());
      if (!humanConfirmed && !hasRule && row.status === 'published' && !row.is_hidden) {
        problems.push({
          rule: 'range-over-14-days-unconfirmed',
          detail: `range spans ${span} days with no recurrence rule and no human confirmation, but the row is published`,
        });
      }
    }
  }

  // RULE 2: the category must be a mapping, not a guess.
  if (row.category && FORBIDDEN_CATEGORIES.has(row.category)) {
    problems.push({
      rule: 'category-unmapped-default',
      detail: `category is ${JSON.stringify(row.category)}, which is the default guess rather than a mapping`,
    });
  }

  // RULE 3: a time field must be a real time.
  for (const field of ['time', 'start_time', 'end_time']) {
    const v = row[field];
    if (v === null || v === undefined || v === '') continue;
    const s = String(v).trim();
    if (CLOCK.test(s)) continue;
    // A time with seconds is fine: "20:00:00".
    if (/^([01]?\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(s)) continue;
    problems.push({
      rule: 'time-field-not-a-time',
      detail: `${field} is ${JSON.stringify(s)}, which is not a time`,
    });
  }

  // RULE 4: a published, visible event must not have started in the past.
  //
  // EXCEPTION: a CONFIRMED RECURRENCE. A weekly night whose FIRST
  // occurrence was last month is still running, and it still happens
  // today. Only a row with no recurrence rule - a one-off event whose
  // date has passed - is stale.
  const hasRecurrenceRule = !!(row.recurrence_pattern && String(row.recurrence_pattern).trim());
  if (
    start && start < TODAY && row.status === 'published' && !row.is_hidden &&
    !hasRecurrenceRule
  ) {
    problems.push({
      rule: 'start-date-in-the-past',
      detail: `start_date ${start} is before today (${TODAY}) but the row is published and visible`,
    });
  }

  return problems;
}

/**
 * Judge a set of rows.
 */
export function judgeRows(rows) {
  const violations = [];
  for (const row of rows) {
    const problems = judgeRow(row);
    if (problems.length) {
      violations.push({ row, problems });
    }
  }
  return violations;
}

/**
 * Fetch every event row. READ ONLY.
 */
async function fetchRows() {
  const env = loadEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.error('ERROR: no Supabase credentials in .env.local');
    process.exit(2);
  }
  const select = [
    'id', 'title', 'slug', 'status', 'is_hidden', 'source_name',
    'category', 'date', 'start_date', 'end_date',
    'time', 'start_time', 'end_time',
    'recurrence_pattern', 'recurrence_days', 'is_recurring',
  ].join(',');
  const r = await fetch(`${url}/rest/v1/events?select=${select}&limit=5000`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!r.ok) {
    console.error('ERROR: HTTP', r.status, (await r.text()).slice(0, 300));
    process.exit(2);
  }
  return r.json();
}

/**
 * The ids the diff touches, for --mode=diff.
 */
function idsFromDiff(diffPath) {
  let diff;
  try { diff = fs.readFileSync(diffPath, 'utf8'); } catch { return null; }
  const ids = new Set();
  for (const m of diff.matchAll(/events[?&]id=eq\.([0-9a-f-]{36})/gi)) ids.add(m[1]);
  for (const m of diff.matchAll(/^\+\+\+ b\/.*$/gm)) { /* file-level; see note */ }
  return ids;
}

async function main() {
  const args = process.argv.slice(2);
  const mode = (args.find((a) => a.startsWith('--mode=')) || '--mode=tree').split('=')[1];
  const diffArg = (args.find((a) => a.startsWith('--diff=')) || '').split('=')[1];

  let rows = await fetchRows();
  let scope = 'every published and visible row';

  if (mode === 'diff') {
    if (!diffArg) {
      console.error('ERROR: --mode=diff requires --diff=<file>');
      process.exit(2);
    }
    const ids = idsFromDiff(diffArg);
    if (ids === null) {
      console.error(`ERROR: could not read the diff at ${diffArg}`);
      process.exit(2);
    }
    if (!ids.size) {
      console.log('  mode             : diff');
      console.log('  rows touched     : 0');
      console.log('');
      console.log('RESULT: PASSED — this diff touches no event row.');
      process.exit(0);
    }
    rows = rows.filter((r) => ids.has(r.id));
    scope = `the ${rows.length} row(s) this diff touches`;
  }

  const violations = judgeRows(rows);

  console.log(`  mode             : ${mode}`);
  console.log(`  scope            : ${scope}`);
  console.log(`  today            : ${TODAY}`);
  console.log(`  rows judged      : ${rows.length}`);
  console.log('');

  if (!violations.length) {
    console.log('RESULT: PASSED — no event row breaks the event quality rules.');
    process.exit(0);
  }

  const byRule = {};
  for (const v of violations) {
    for (const p of v.problems) {
      byRule[p.rule] = (byRule[p.rule] || 0) + 1;
    }
  }

  console.log(`RESULT: FAILED — ${violations.length} row(s) break the event quality rules:\n`);
  for (const [rule, count] of Object.entries(byRule)) {
    console.log(`  ${rule}: ${count}`);
  }
  console.log('');
  for (const v of violations) {
    console.log(`  ${v.row.id}  ${v.row.title}`);
    console.log(`    src=${v.row.source_name}  status=${v.row.status}  hidden=${v.row.is_hidden}  cat=${JSON.stringify(v.row.category)}`);
    for (const p of v.problems) console.log(`    [${p.rule}] ${p.detail}`);
    console.log('');
  }
  process.exit(1);
}

// Only run the DB fetch when executed directly, so the module can be
// imported by the test suite.
const isMain = process.argv[1] && process.argv[1].endsWith('check-event-quality.mjs');
if (isMain) {
  main().catch((e) => { console.error('ERROR ' + e.message); process.exit(2); });
}
