#!/usr/bin/env node
/**
 * THE PART 2 TABLE — one row per content route, with a verdict.
 *
 * The verdict is derived from evidence, not from a guess:
 *
 *   REBUILD FROM DB   the approved venues table holds enough entries for
 *                     that category to render a real page, and the route
 *                     has a data layer to render them from
 *   PLACEHOLDER      the table does not hold enough, so the page becomes
 *                     the shared "page being rebuilt" layout
 *   DELETE            the page should not exist
 *   CLEAN             it already has a data layer, or it renders no
 *                     entity data at all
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

// The approved venues per category, measured from the live database.
const APPROVED_BY_CATEGORY = {
  hotel: 3,
  restaurant: 3,
  'entertainment-venue': 3,
  'shopping-mall': 1,
  cafe: 1,
  nightclub: 1,
  lounge: 1,
};
// How many approved entries a category needs before it can carry a page.
const MINIMUM_FOR_A_PAGE = 3;

// The category each suspect route is about, and whether the DB can carry it.
const ROUTE_CATEGORY = {
  '/best-restaurants-bahrain': 'restaurant',
  '/best-cafes-bahrain': 'cafe',
  '/best-brunches-bahrain': null,
  '/best-hotels-bahrain': 'hotel',
  '/explore/shopping': 'shopping-mall',
  '/explore/spas': null,
  '/guides/best-fine-dining-bahrain': 'restaurant',
  '/guides/best-korean-restaurants-bahrain': 'restaurant',
  '/guides/best-lebanese-restaurants-bahrain': 'restaurant',
  '/guides/best-mexican-restaurants-bahrain': 'restaurant',
  '/guides/best-steakhouses-bahrain': 'restaurant',
  '/guides/best-turkish-restaurants-bahrain': 'restaurant',
  '/guides/brands/cheesecake-factory': 'restaurant',
  '/guides/brands/costa-coffee': 'cafe',
  '/guides/brands/five-guys': 'restaurant',
  '/guides/brands/shake-shack': 'restaurant',
  '/guides/brands/starbucks': 'cafe',
  '/nightlife-bahrain': 'lounge',
  '/guides/malls/bahrain-mall': 'shopping-mall',
  '/guides/malls/city-centre-bahrain': 'shopping-mall',
  '/guides/malls/dana-mall': 'shopping-mall',
  '/guides/malls/dragon-city': 'shopping-mall',
  '/guides/malls/enma-mall': 'shopping-mall',
  '/guides/malls/marassi-galleria': 'shopping-mall',
  '/guides/malls/moda-mall': 'shopping-mall',
  '/guides/malls/oasis-mall': 'shopping-mall',
  '/guides/malls/seef-mall': 'shopping-mall',
  '/guides/malls/souq-al-baraha': 'shopping-mall',
  '/guides/malls/the-avenues': 'shopping-mall',
};

// Pages that are not entity data at all.
const NOT_ENTITY_DATA = new Set([
  '/advertise', '/sponsors', '/list-event', '/emergency', '/contact',
  '/content-guidelines', '/register-venue', '/submit-venue', '/become-a-guide',
  '/become-an-artist', '/search', '/sitemap', '/offers', '/venues', '/offline',
  '/privacy', '/terms', '/blogs', '/explore', '/explore/community',
  '/explore/hotels', '/explore/kids', '/explore/tours', '/events/today',
  '/events/calendar', '/guides/souks',
]);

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
function routePathOf(f) {
  let rel = path.relative(path.join(SRC, 'app'), f);
  rel = rel.replace(/\/?page\.tsx$/, '').replace(/\/\[[^\]]+\]/g, '/[slug]');
  return '/' + rel;
}

const files = walk(path.join(SRC, 'app')).filter((f) => f.endsWith('page.tsx'))
  .filter((f) => {
    const rel = path.relative(path.join(SRC, 'app'), f);
    return !rel.startsWith('admin' + path.sep) && !rel.startsWith('venue-portal' + path.sep);
  });

(async () => {
  let sitemap = new Set();
  try {
    const r = await fetch(`${BASE}/sitemap.xml`);
    const t = await r.text();
    for (const m of t.matchAll(/<loc>([^<]+)<\/loc>/g)) sitemap.add(new URL(m[1]).pathname);
  } catch {}

  const rows = [];
  for (const f of files) {
    const rp = routePathOf(f);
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
    const own = fs.readFileSync(f, 'utf8');
    const ld = new Set([...own.matchAll(/'@type':\s*'([A-Za-z]+)'/g)].map((m) => m[1]));
    for (const b of ['AggregateRating','Review','Restaurant','ItemList','FAQPage','Event','Offer','LocalBusiness','Store','ShoppingCenter']) {
      if (new RegExp(`'@type':\\s*'${b}'`).test(own)) ld.add(b);
    }
    const assertsRating = rating || ld.has('AggregateRating') || ld.has('Review');
    const assertsList = ld.has('Restaurant') || ld.has('ItemList') || ld.has('Event') ||
                       ld.has('Offer') || ld.has('LocalBusiness') || ld.has('Store') || ld.has('ShoppingCenter');
    rows.push({
      route: rp, hasData, price, time, rating: assertsRating, capacity,
      names: names.size, ld: [...ld].filter((t) => !['Organization','WebSite','Article','ImageObject','BreadcrumbList','Question','Answer','CollectionPage','WebPage','TouristTrip','Schedule','Service','Country','OfferCatalog','Brand','PostalAddress','GeoCoordinates','LocationFeatureSpecification','OpeningHoursSpecification','Event','Place'].includes(t)),
      inSitemap: sitemap.has(rp) || [...sitemap].some((s) => rp !== '/' && s.startsWith(rp)),
      isDynamic: rp.includes('[slug]'),
    });
  }

  rows.sort((a, b) => a.route.localeCompare(b.route));

  const md = [];
  md.push('| route | hardcoded? | named entities rendered | asserts prices/times/ratings? | indexed in GSC? | impressions | verdict |');
  md.push('|---|---|---|---|---|---|---|');

  let counts = { rebuild: 0, placeholder: 0, clean: 0, delete: 0 };

  for (const r of rows) {
    const asserts = [];
    if (r.price) asserts.push('price');
    if (r.time) asserts.push('time');
    if (r.rating) asserts.push('rating');
    if (r.capacity) asserts.push('capacity');
    if (r.ld.length) asserts.push('LD:' + r.ld.join('/'));

    let verdict;
    const cat = ROUTE_CATEGORY[r.route];
    if (r.hasData) {
      verdict = 'CLEAN (data-driven)';
      counts.clean++;
    } else if (NOT_ENTITY_DATA.has(r.route) || r.names === 0) {
      verdict = 'CLEAN';
      counts.clean++;
    } else if (cat === null) {
      // No category mapping: the DB cannot carry this page.
      verdict = 'PLACEHOLDER';
      counts.placeholder++;
    } else {
      const n = APPROVED_BY_CATEGORY[cat] || 0;
      if (n >= MINIMUM_FOR_A_PAGE) {
        verdict = `REBUILD FROM DB (${n} approved ${cat}${n === 1 ? '' : 's'})`;
        counts.rebuild++;
      } else {
        verdict = `PLACEHOLDER (only ${n} approved ${cat}${n === 1 ? '' : 's'})`;
        counts.placeholder++;
      }
    }

    md.push(`| \`${r.route}\` | ${r.hasData ? 'no' : 'YES'} | ${r.names || '-'} | ${asserts.length ? asserts.join(', ') : 'no'} | ${r.inSitemap ? 'in sitemap' : 'no'} | ask Premiera | ${verdict} |`);
  }

  console.log(md.join('\n'));
  console.log('\n=== VERDICT COUNTS ===');
  console.log(`  REBUILD FROM DB : ${counts.rebuild}`);
  console.log(`  PLACEHOLDER     : ${counts.placeholder}`);
  console.log(`  DELETE          : ${counts.delete}`);
  console.log(`  CLEAN           : ${counts.clean}`);
  console.log(`  TOTAL           : ${rows.length}`);

  fs.writeFileSync('/tmp/part2_table.md', md.join('\n') + '\n');
})().catch((e) => { console.error('ERROR ' + e.message); process.exit(1); });
