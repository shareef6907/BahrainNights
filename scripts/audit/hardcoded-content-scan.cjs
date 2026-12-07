#!/usr/bin/env node
/**
 * THE HARD-CODED CONTENT DETECTOR — the Part 2 audit, and the model for
 * the Part 3 gate.
 *
 * A content route is "hardcoded" when it renders named venues, events,
 * attractions, prices, times, ratings or capacities, and never reaches a
 * data layer.
 *
 * The naive test is "does the file contain a db call". That misses most of
 * the site, because most routes are a thin server component that renders
 * a CLIENT component, and the client component is the one that fetches.
 *
 * So this walks the import graph from every route and asks: does ANY
 * reachable file in that route's tree call a data layer?
 *
 * READ ONLY. It writes nothing.
 */
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');

// --- what counts as a data layer -------------------------------------------
const DATA_CALL = /from\(['"]?[a-z_]+['"]?\)|supabase|createClient|fetch\(['"`]https?:|prisma|drizzle|getServerSideProps|getStaticProps/;

// --- what counts as an entity-looking literal -----------------------------
// A price.
const PRICE = /\b\d{1,3}\s*[-–]\s*\d{1,3}\s*BHD\b|\bBHD\s*\d|\$\$\$|\bprice:\s*['"]/i;
// A time.
const TIME = /\b\d{1,2}\s*(?:AM|PM|am|pm)\b|\b\d{1,2}:\d{2}\b.*(?:open|close|start|end|night)/i;
// A rating or review.
const RATING = /\brating:\s*\d|\breviewCount|\baggregateRating|\bratingValue|\breviewCount|\b\d\.\d\s*\/\s*5\b/;
// A capacity / hours string.
const CAPACITY = /\bcapacity:\s*['"]|\bseats['"]?\s*[:=]|\bhours:\s*['"]/i;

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

// --- the import graph -----------------------------------------------------
const IMPORT_RE = /(?:import\s+(?:[\s\S]*?)\s*from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|require\(['"]([^'"]+)['"]\))/g;

function resolveLocal(spec, fromFile) {
  if (!spec.startsWith('@/') && !spec.startsWith('./') && !spec.startsWith('../')) return null;
  let base;
  if (spec.startsWith('@/')) base = path.join(SRC, spec.slice(2));
  else base = path.resolve(path.dirname(fromFile), spec);
  const tries = [base, base + '.tsx', base + '.ts', base + '.jsx', base + '.js',
                 path.join(base, 'index.tsx'), path.join(base, 'index.ts')];
  for (const t of tries) {
    try { if (fs.statSync(t).isFile()) return t; } catch {}
  }
  return null;
}

/** Every file reachable from `entry`, following local imports. */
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

// --- the routes -----------------------------------------------------------
const routeFiles = walk(path.join(SRC, 'app'))
  .filter((f) => f.endsWith('page.tsx') || f.endsWith('route.ts'))
  .filter((f) => !f.includes(`${path.sep}api${path.sep}`));

function routePath(f) {
  let rel = path.relative(path.join(SRC, 'app'), f);
  rel = rel.replace(/\/?(page|route)\.tsx$/, '');
  rel = rel.replace(/\/\[[^\]]+\]/g, '/[slug]');
  return '/' + rel;
}

function isContentRoute(f) {
  if (f.endsWith('route.ts')) return false;          // API route, not a page
  const rel = path.relative(path.join(SRC, 'app'), f);
  if (rel.startsWith('admin' + path.sep)) return false;
  if (rel.startsWith('venue-portal' + path.sep)) return false;
  if (rel.startsWith('(')) return true;                // route groups
  return true;
}

const rows = [];
for (const f of routeFiles) {
  if (!isContentRoute(f)) continue;
  const rel = path.relative(ROOT, f);
  const tree = reachable(f);
  const hasData = tree.some((t) => {
    try { return DATA_CALL.test(fs.readFileSync(t, 'utf8')); } catch { return false; }
  });
  const src = fs.readFileSync(f, 'utf8');
  // entity literals anywhere in the route's own file AND its tree
  let hits = { price: 0, time: 0, rating: 0, capacity: 0 };
  let names = new Set();
  for (const t of tree) {
    let s;
    try { s = fs.readFileSync(t, 'utf8'); } catch { continue; }
    if (PRICE.test(s)) hits.price++;
    if (TIME.test(s)) hits.time++;
    if (RATING.test(s)) hits.rating++;
    if (CAPACITY.test(s)) hits.capacity++;
    for (const m of s.matchAll(/\bname:\s*['"]([A-Z][^'"]{2,40})['"]/g)) names.add(m[1]);
  }
  rows.push({
    route: routePath(f),
    file: rel,
    treeSize: tree.length,
    hasData,
    hits,
    nameCount: names.size,
    sampleNames: [...names].slice(0, 6),
    isDynamic: /\[slug\]|\[id\]/.test(routePath(f)),
  });
}

rows.sort((a, b) => a.route.localeCompare(b.route));

console.log('=================================================================');
console.log(' ROUTE AUDIT — every content route in src/app');
console.log('=================================================================');
console.log(` routes audited: ${rows.length}\n`);

const suspect = rows.filter((r) => !r.hasData && (r.hits.price || r.hits.time || r.hits.rating || r.hits.capacity || r.nameCount > 0));
const clean = rows.filter((r) => r.hasData);
const quiet = rows.filter((r) => !r.hasData && !suspect.includes(r));

console.log(` with a data layer reachable : ${clean.length}`);
console.log(` hardcoded, no entity literals: ${quiet.length}`);
console.log(` SUSPECT (no data layer, but renders entity-looking literals): ${suspect.length}`);
console.log('');

console.log('--- SUSPECT ROUTES (the ones to triage) ---');
console.log('');
for (const r of suspect) {
  const flags = [];
  if (r.hits.price) flags.push('price');
  if (r.hits.time) flags.push('time');
  if (r.hits.rating) flags.push('rating');
  if (r.hits.capacity) flags.push('capacity');
  console.log(`${r.route}`);
  console.log(`   file: ${r.file}`);
  console.log(`   tree: ${r.treeSize} file(s), data layer: NO`);
  console.log(`   asserts: ${flags.join(', ') || '(none of those)'}`);
  console.log(`   named entities: ${r.nameCount}${r.sampleNames.length ? '  e.g. ' + r.sampleNames.join(', ') : ''}`);
  console.log('');
}

console.log('--- QUIET (no data layer, no entity literals) ---');
console.log('  ' + quiet.map((r) => r.route).join('\n  '));

console.log('');
console.log('--- HAS A DATA LAYER (needs a different check) ---');
console.log('  ' + clean.map((r) => r.route).join('\n  '));
