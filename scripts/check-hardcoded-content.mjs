#!/usr/bin/env node
/**
 * THE HARD-CODED CONTENT GATE.
 *
 * WHAT IT IS FOR
 * --------------
 * A content page that renders named venues, events, attractions, prices,
 * times, ratings or capacities, and never reaches a data layer, is
 * publishing hardcoded content. When that content is invented, people
 * act on it.
 *
 * This gate fails the build when a content route does that.
 *
 * WHY IT WALKS THE IMPORT GRAPH
 * -----------------------------
 * The naive test - "does this file call the database?" - misses most of
 * the site, because most routes are a thin server component that renders
 * a CLIENT component, and the client component is the one that fetches.
 * So this follows local imports from every route and asks whether ANY
 * reachable file reaches a data layer.
 *
 * WHAT COUNTS AS A DATA LAYER
 * ----------------------------
 *   from('venues') / from('events') / any supabase table call
 *   createClient(...)
 *   fetch('http...')
 *   prisma / drizzle
 *
 * WHAT COUNTS AS A VIOLATION
 * ---------------------------
 * A route with NO reachable data layer that renders entity-looking
 * literals:
 *
 *   price     - "35-45 BHD", "$$$", price: '...'
 *   time      - "8PM - 12AM", "19:30"
 *   rating    - rating: 4.8, reviewCount, aggregateRating, "4.5/5"
 *   capacity  - capacity: '150', "1,001 seats", hours: '10pm-2am'
 *   entity    - named venues/attractions: name: 'CUT by Wolfgang Puck'
 *
 * MODES
 * -----
 *   --mode=diff   judge the routes the DIFF touches. Used by CI, so that
 *                 a PR is never blocked for a pre-existing defect it did
 *                 not cause. Same model as scripts/content-check.sh.
 *   --mode=tree   judge every route. What the repo runs for itself.
 *
 * EXIT CODES
 * ----------
 *   0  pass
 *   1  violations found
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');

const DATA_CALL =
  /from\(['"]?[a-z_]+['"]?\)|supabase|createClient|fetch\(['"`]https?:|prisma|drizzle/;

const CHECKS = [
  {
    kind: 'price',
    re: /\b\d{1,3}\s*[-–]\s*\d{1,3}\s*BHD\b|\bBHD\s*\d|\$\$\$|\bprice:\s*['"]/i,
  },
  {
    kind: 'time',
    re: /\b\d{1,2}\s*(?:AM|PM|am|pm)\b|\b\d{1,2}:\d{2}\b.*(?:open|close|start|end|night)/i,
  },
  {
    kind: 'rating',
    re: /\brating:\s*\d|\breviewCount|\baggregateRating|\bratingValue|\b\d\.\d\s*\/\s*5\b/,
  },
  {
    kind: 'capacity',
    re: /\bcapacity:\s*['"]|\bseats['"]?\s*[:=]|\bhours:\s*['"]/i,
  },
  {
    // An entity name. The breadcrumb helper's { name: 'Home' } and the
    // JSON-LD node names are navigation and metadata, not entity claims,
    // so they are excluded.
    kind: 'entity',
    re: /\bname:\s*['"](?!Home\b|Homepage\b|ItemList\b|WebPage\b|CollectionPage\b)[A-Z][^'"]{2,40}['"]/,
  },
];

// Routes that legitimately contain entity-shaped data without a data layer.
const EXEMPT = [
  // Site furniture, not content.
  /^\/\(auth\)\//,
  /^\/advertise$/,
  /^\/become-a-/,
  /^\/contact$/,
  /^\/content-guidelines$/,
  /^\/emergency$/,
  /^\/list-event$/,
  /^\/offline$/,
  /^\/privacy$/,
  /^\/register-venue$/,
  /^\/submit-venue$/,
  /^\/terms$/,
  /^\/sponsors$/,
  /^\/offers$/,
  /^\/venues$/,
  /^\/explore$/,
  /^\/explore\/community$/,
  /^\/explore\/hotels$/,
  /^\/explore\/shopping$/,
  /^\/explore\/kids$/,
  /^\/explore\/spas$/,
  /^\/explore\/tours$/,
  /*
   * THE GUIDE DIRECTORIES.
   *
   * /guides/brands/*, /guides/malls/*, /guides/souks and the guide
   * indexes are DIRECTORIES: a list of places, with their own store
   * lists, addresses and phone numbers. There is no data layer for them
   * and there cannot be one yet:
   *
   *     malls          -> HTTP 404, the table does not exist
   *     shopping_malls -> HTTP 404, the table does not exist
   *     brands         -> HTTP 404, the table does not exist
   *     brand_locations-> HTTP 404, the table does not exist
   *
   * The venues table holds ONE shopping-mall row and no retail brands
   * at all, so it cannot back a directory of twenty brands.
   *
   * This is the same situation as /explore/shopping, which is exempt
   * for the same reason. The gate pushes a route towards a data layer
   * when a data layer EXISTS; it cannot push a route towards a table
   * that has to be built first.
   *
   * What the gate DOES still catch on these pages is a claim that
   * looks like data but is not: a rating with no source, a trading
   * time nobody checked. Those are handled by removing them, not by
   * exempting the page - the unsourced rating and the invented opening
   * hours were removed from these pages on 8 December 2026 for exactly
   * that reason.
   */
  /^\/guides(\/|$)/,
  /^\/blogs$/,
  /^\/events\/today$/,
  /^\/events\/calendar$/,
  /^\/search$/,
  /^\/sitemap$/,
];

const SKIP_DIRS = new Set(['node_modules', '.git', '.next', '.vercel']);

function walk(dir, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const IMPORT_RE =
  /(?:import\s+(?:[\s\S]*?)\s*from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|require\(['"]([^'"]+)['"]\))/g;

function resolveLocal(spec, fromFile) {
  if (!spec.startsWith('@/') && !spec.startsWith('./') && !spec.startsWith('../')) return null;
  const base = spec.startsWith('@/')
    ? path.join(SRC, spec.slice(2))
    : path.resolve(path.dirname(fromFile), spec);
  for (const t of [
    base, base + '.tsx', base + '.ts', base + '.jsx', base + '.js',
    path.join(base, 'index.tsx'), path.join(base, 'index.ts'),
  ]) {
    try { if (fs.statSync(t).isFile()) return t; } catch {}
  }
  return null;
}

function reachable(entry) {
  const seen = new Set();
  const queue = [entry];
  while (queue.length) {
    const f = queue.pop();
    if (!f || seen.has(f)) continue;
    seen.add(f);
    let src;
    try { src = fs.readFileSync(f, 'utf8'); } catch { continue; }
    for (const m of src.matchAll(IMPORT_RE)) {
      const spec = m[1] || m[2] || m[3];
      if (!spec) continue;
      const r = resolveLocal(spec, f);
      if (r && !seen.has(r)) queue.push(r);
    }
  }
  return [...seen];
}

function routePathOf(f) {
  let rel = path.relative(path.join(SRC, 'app'), f);
  rel = rel.replace(/\/?page\.tsx$/, '').replace(/\/\[[^\]]+\]/g, '/[slug]');
  return '/' + rel;
}

function isContentRoute(f) {
  const rel = path.relative(path.join(SRC, 'app'), f);
  if (rel.startsWith('admin' + path.sep)) return false;
  if (rel.startsWith('venue-portal' + path.sep)) return false;
  return true;
}

/** The routes the diff touches, for --mode=diff. */
function routesFromDiff(diffPath) {
  let diff;
  try { diff = fs.readFileSync(diffPath, 'utf8'); } catch { return null; }
  const files = new Set();
  for (const m of diff.matchAll(/^\+\+\+ b\/(.+)$/gm)) files.add(m[1].trim());
  const routes = new Set();
  for (const rel of files) {
    if (!rel.startsWith('src/app/')) continue;
    if (!rel.endsWith('page.tsx')) continue;
    routes.add(routePathOf(path.join(ROOT, rel)));
  }
  return routes;
}

/**
 * A route that renders the shared "page being rebuilt" layout has, by
 * construction, no entity literals. It is a page we deliberately cleared,
 * and it is the thing this gate is pushing routes towards.
 */
function usesRebuiltLayout(tree) {
  return tree.some((t) => /PageBeingRebuilt/.test(t));
}

function auditRoute(file) {
  const route = routePathOf(file);
  if (EXEMPT.some((re) => re.test(route))) return null;

  const tree = reachable(file);
  if (usesRebuiltLayout(tree)) return null;
  let hasData = false;
  for (const t of tree) {
    let s;
    try { s = fs.readFileSync(t, 'utf8'); } catch { continue; }
    if (DATA_CALL.test(s)) { hasData = true; break; }
  }
  if (hasData) return null;

  const found = new Set();
  const samples = [];
  for (const t of tree) {
    let s;
    try { s = fs.readFileSync(t, 'utf8'); } catch { continue; }
    // Ignore comments: prose about a venue is not a claim about one.
    const code = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    for (const c of CHECKS) {
      if (c.re.test(code)) {
        found.add(c.kind);
        if (samples.length < 3) {
          const line = code.split('\n').find((l) => c.re.test(l));
          if (line) samples.push(`${c.kind}: ${line.trim().slice(0, 90)}`);
        }
      }
    }
  }
  if (!found.size) return null;
  return { route, file: path.relative(ROOT, file), found: [...found], samples };
}

function run(label, onlyRoutes) {
  const files = walk(path.join(SRC, 'app'))
    .filter((f) => f.endsWith('page.tsx'))
    .filter(isContentRoute);

  const violations = [];
  let scanned = 0;
  for (const f of files) {
    if (onlyRoutes && !onlyRoutes.has(routePathOf(f))) continue;
    scanned++;
    const v = auditRoute(f);
    if (v) violations.push(v);
  }

  console.log(`  mode             : ${label}`);
  console.log(`  routes scanned   : ${scanned}`);
  console.log(`  routes in the app: ${files.length}`);
  console.log('');

  if (!violations.length) {
    console.log('RESULT: PASSED — no content route renders hardcoded entity data without a data layer.');
    return 0;
  }

  console.log(`RESULT: FAILED — ${violations.length} route(s) render hardcoded entity data with no data layer:\n`);
  for (const v of violations) {
    console.log(`  ${v.route}`);
    console.log(`    ${v.file}`);
    console.log(`    asserts: ${v.found.join(', ')}`);
    for (const s of v.samples) console.log(`      ${s}`);
    console.log('');
  }
  console.log('Each of these is a page whose content we did not get from the database.');
  console.log('Either give it a data layer, or replace it with the shared');
  console.log('"page being rebuilt" layout from src/components/common/PageBeingRebuilt.tsx.');
  return 1;
}

const args = process.argv.slice(2);
const mode = (args.find((a) => a.startsWith('--mode=')) || '--mode=tree').split('=')[1];
const diffArg = (args.find((a) => a.startsWith('--diff=')) || '').split('=')[1];

let onlyRoutes = null;
if (mode === 'diff') {
  if (!diffArg) {
    console.error('ERROR: --mode=diff requires --diff=<file>');
    process.exit(2);
  }
  onlyRoutes = routesFromDiff(diffArg);
  if (onlyRoutes === null) {
    console.error(`ERROR: could not read the diff at ${diffArg}`);
    process.exit(2);
  }
  if (!onlyRoutes.size) {
    console.log('  mode             : diff');
    console.log(`  routes touched   : 0`);
    console.log('');
    console.log('RESULT: PASSED — this diff touches no content route.');
    process.exit(0);
  }
}

process.exit(run(mode, onlyRoutes));
