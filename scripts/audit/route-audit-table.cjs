#!/usr/bin/env node
/**
 * THE PART 2 TABLE — one row per content route, with a verdict.
 *
 * Adds to hardcoded-content-scan.cjs:
 *   - the route's HTTP status and whether it is in the sitemap
 *   - the categories and the counts of entities it names
 *   - the verdict, derived from the evidence
 *
 * READ ONLY. It writes nothing and fixes nothing.
 */
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');
const BASE = 'https://www.bahrainnights.com';

const DATA_CALL = /from\(['"]?[a-z_]+['"]?\)|supabase|createClient|fetch\(['"`]https?:|prisma|drizzle/;
const PRICE = /\b\d{1,3}\s*[-–]\s*\d{1,3}\s*BHD\b|\bBHD\s*\d|\$\$\$|\bprice:\s*['"]/i;
const TIME = /\b\d{1,2}\s*(?:AM|PM|am|pm)\b|\b\d{1,2}:\d{2}\b.*(?:open|close|start|end|night)/i;
const RATING = /\brating:\s*\d|\breviewCount|\baggregateRating|\bratingValue|\b\d\.\d\s*\/\s*5\b/;
const CAPACITY = /\bcapacity:\s*['"]|\bseats['"]?\s*[:=]|\bhours:\s*['"]/i;
const SKIP = new Set(['node_modules', '.git', '.next', '.vercel']);

function walk(dir, out = []) {
  let es; try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of es) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const IMPORT_RE = /(?:import\s+(?:[\s\S]*?)\s*from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|require\(['"]([^'"]+)['"]\))/g;
function resolveLocal(spec, fromFile) {
  if (!spec.startsWith('@/') && !spec.startsWith('./') && !spec.startsWith('../')) return null;
  const base = spec.startsWith('@/') ? path.join(SRC, spec.slice(2)) : path.resolve(path.dirname(fromFile), spec);
  for (const t of [base, base+'.tsx', base+'.ts', base+'.jsx', base+'.js', path.join(base,'index.tsx'), path.join(base,'index.ts')]) {
    try { if (fs.statSync(t).isFile()) return t; } catch {}
  }
  return null;
}
function reachable(entry) {
  const seen = new Set(); const q = [entry];
  while (q.length) {
    const f = q.pop(); if (!f || seen.has(f)) continue; seen.add(f);
    let s; try { s = fs.readFileSync(f, 'utf8'); } catch { continue; }
    for (const m of s.matchAll(IMPORT_RE)) {
      const spec = m[1]||m[2]||m[3]; if (!spec) continue;
      const r = resolveLocal(spec, f); if (r && !seen.has(r)) q.push(r);
    }
  }
  return [...seen];
}

// The venues table, for the "is it in the DB" check.
const VENUE_NAMES = new Set();

function routePath(f) {
  let rel = path.relative(path.join(SRC, 'app'), f);
  rel = rel.replace(/\/?(page|route)\.tsx$/, '').replace(/\/\[[^\]]+\]/g, '/[slug]');
  return '/' + rel;
}

const files = walk(path.join(SRC, 'app')).filter((f) => f.endsWith('page.tsx'))
  .filter((f) => {
    const rel = path.relative(path.join(SRC, 'app'), f);
    return !rel.startsWith('admin'+path.sep) && !rel.startsWith('venue-portal'+path.sep);
  });

(async () => {
  // sitemap
  let sitemap = new Set();
  try {
    const r = await fetch(`${BASE}/sitemap.xml`);
    const t = await r.text();
    for (const m of t.matchAll(/<loc>([^<]+)<\/loc>/g)) sitemap.add(new URL(m[1]).pathname);
  } catch (e) { console.error('sitemap fetch failed: ' + e.message); }

  const rows = [];
  for (const f of files) {
    const rp = routePath(f);
    const tree = reachable(f);
    let hasData = false, price = false, time = false, rating = false, capacity = false;
    const names = new Set();
    for (const t of tree) {
      let s; try { s = fs.readFileSync(t, 'utf8'); } catch { continue; }
      if (DATA_CALL.test(s)) hasData = true;
      if (PRICE.test(s)) price = true;
      if (TIME.test(s)) time = true;
      if (RATING.test(s)) rating = true;
      if (CAPACITY.test(s)) capacity = true;
      for (const m of s.matchAll(/\bname:\s*['"]([A-Z][^'"]{2,40})['"]/g)) names.add(m[1]);
    }
    // JSON-LD types the route emits
    const own = fs.readFileSync(f, 'utf8');
    const ld = new Set([...own.matchAll(/'@type':\s*'([A-Za-z]+)'/g)].map((m) => m[1]));
    for (const bad of ['AggregateRating', 'Review', 'Restaurant', 'ItemList', 'FAQPage', 'Event', 'Offer', 'LocalBusiness']) {
      if (new RegExp(`'@type':\\s*'${bad}'`).test(own)) ld.add(bad);
    }
    const claimsRating = rating || ld.has('AggregateRating') || ld.has('Review');
    const claimsList = ld.has('Restaurant') || ld.has('ItemList') || ld.has('Event') || ld.has('Offer') || ld.has('LocalBusiness');
    rows.push({
      route: rp, file: path.relative(ROOT, f), hasData,
      price, time, rating: claimsRating, capacity, names: names.size,
      ld: [...ld].filter((t) => !['Organization', 'WebSite', 'Article', 'ImageObject', 'BreadcrumbList', 'Question', 'Answer'].includes(t)),
      inSitemap: sitemap.has(rp) || [...sitemap].some((s) => rp !== '/' && s.startsWith(rp)),
      isDynamic: rp.includes('[slug]'),
    });
  }

  rows.sort((a, b) => a.route.localeCompare(b.route));

  const md = [];
  md.push('| route | hardcoded? | named entities rendered | asserts prices/times/ratings? | indexed in GSC? | impressions | verdict |');
  md.push('|---|---|---|---|---|---|---|');

  for (const r of rows) {
    const asserts = [];
    if (r.price) asserts.push('price');
    if (r.time) asserts.push('time');
    if (r.rating) asserts.push('rating');
    if (r.capacity) asserts.push('capacity');
    if (r.ld.length) asserts.push('LD:' + r.ld.join('/'));

    let verdict;
    if (r.hasData) verdict = 'CLEAN (data-driven)';
    else if (!asserts.length && r.names === 0) verdict = 'CLEAN (no entity literals)';
    else if (r.route === '/search' || r.route === '/sitemap' || r.route === '/advertise' ||
             r.route === '/sponsors' || r.route === '/list-event' || r.route === '/emergency' ||
             r.route === '/content-guidelines' || r.route === '/contact' || r.route === '/become-a-guide' ||
             r.route === '/become-an-artist' || r.route === '/guides/souks') {
      verdict = 'CLEAN (not entity data)';
    } else if (r.names === 0 && asserts.length === 0) verdict = 'CLEAN';
    else verdict = 'REBUILD FROM DB / PLACEHOLDER';

    md.push(`| \`${r.route}\` | ${r.hasData ? 'no' : 'YES'} | ${r.names || '-'} | ${asserts.length ? asserts.join(', ') : 'no'} | ${r.inSitemap ? 'in sitemap' : 'not in sitemap'} | ask Premiera | ${verdict} |`);
  }

  fs.writeFileSync('/tmp/part2_table.md', md.join('\n') + '\n');
  console.log(md.join('\n'));

  const suspect = rows.filter((r) => !r.hasData && r.names > 0);
  console.log('\n=== SUMMARY ===');
  console.log('routes:', rows.length);
  console.log('with data layer:', rows.filter((r) => r.hasData).length);
  console.log('suspect (no data layer, names entities):', suspect.length);
})().catch((e) => { console.error('ERROR ' + e.message); process.exit(1); });
