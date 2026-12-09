#!/usr/bin/env node
/**
 * Verifies that every URL in the live sitemap answers 200.
 *
 * A sitemap is a list of URLs you are asking a crawler to fetch. If any of
 * them answers 404 or 307, the sitemap is sending the crawler somewhere that
 * does not serve the content it promised -- and the crawler is spending crawl
 * budget to find that out. Google reports these as "Submitted and indexed"
 * problems, or simply ignores the sitemap.
 *
 * THE CLASS THIS EXISTS TO CATCH
 * -------------------------------
 * A sitemap entry is generated from a DATABASE query, and the page it points
 * at is gated by its OWN query. When those two filters drift apart, the
 * sitemap publishes URLs the page refuses to serve. That is exactly what
 * happened on 9 Dec 2026:
 *
 *   - `src/app/sitemap.ts` read venues with `.eq('status', 'approved')` only.
 *   - `src/app/places/[slug]/page.tsx` calls notFound() unless the venue is
 *     approved AND not hidden.
 *   - `enma-mall` is approved but hidden, so it was in the sitemap and the
 *     page was a 404.
 *
 * The same drift put `/events/today` in the sitemap, where it is a 307 to
 * `/events?time=today` -- a redirect, not a page.
 *
 * The check is therefore not "is the sitemap well formed". It is "does every
 * URL the sitemap advertises actually serve that content".
 *
 * READ-ONLY. It fetches pages; it changes nothing.
 *
 * Usage:
 *   node scripts/verify-sitemap-urls.mjs
 *   node scripts/verify-sitemap-urls.mjs --site https://www.bahrainnights.com
 *   node scripts/verify-sitemap-urls.mjs --sitemap https://www.bahrainnights.com/sitemap.xml
 *
 *   # check a LOCAL build: the sitemap still contains absolute production
 *   # URLs, so they are rewritten onto the local server before fetching.
 *   node scripts/verify-sitemap-urls.mjs --site http://localhost:3111 \
 *     --sitemap http://localhost:3111/sitemap.xml
 *
 * Exits non-zero if any sitemap URL does not answer 200.
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const CONCURRENCY = 12;
const ATTEMPTS = 3;
const TIMEOUT_MS = 20000;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1].replace(/\/$/, '') : fallback;
}

const SITE = arg('site', 'https://www.bahrainnights.com');
const SITEMAP_URL = arg('sitemap', `${SITE}/sitemap.xml`);

// The host the sitemap is SUPPOSED to advertise. It is the production host
// even when the sitemap is read from a local server, because the sitemap's
// contents are absolute production URLs (BASE_URL is a constant in
// `src/app/sitemap.ts`) -- rewriting them for the local fetch must not
// change what the check says about their host.
const EXPECT_HOST = arg('expect-host', 'www.bahrainnights.com');

// The user agent says what this is. A site that blocks unknown agents should
// not be able to hide a broken sitemap from its own audit.
const UA = 'Mozilla/5.0 (compatible; BahrainNightsSitemapAudit/1.0; +https://www.bahrainnights.com)';

/** Fetch with a timeout and a couple of retries -- a flaky network is not a broken URL. */
async function statusOf(url) {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' },
      });
      return { status: res.status, location: res.headers.get('location') };
    } catch (err) {
      if (attempt === ATTEMPTS) return { status: 0, error: err.message };
      await new Promise((r) => setTimeout(r, 500 * attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  return { status: 0, error: 'unreachable' };
}

/** Pull every <loc> out of a sitemap or sitemap index. */
function parseLocs(xml) {
  const locs = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1].trim());
  // A sitemap INDEX points at other sitemaps. Follow it one level so an
  // index-shaped sitemap is checked the same way as a flat one.
  if (/<sitemapindex/i.test(xml)) {
    const nested = [];
    for (const l of locs) nested.push(l);
    return nested;
  }
  return locs;
}

/**
 * Where a sitemap URL should actually be fetched from.
 *
 * The sitemap lists absolute production URLs. When the check runs against a
 * LOCAL server, those URLs must be rewritten onto the local origin -- or the
 * check silently verifies production while claiming to verify the local
 * build, which is the worst possible failure for an audit.
 */
function fetchTarget(url) {
  const local = new URL(SITE);
  const target = new URL(url);
  if (target.host !== local.host) {
    target.protocol = local.protocol;
    target.host = local.host;
    return target.toString();
  }
  return url;
}

console.log(`# sitemap: ${SITEMAP_URL}`);
console.log(`# target:  ${SITE}`);

const xml = await (await fetch(SITEMAP_URL, { headers: { 'user-agent': UA } })).text();

// Follow a sitemap index (one level) so the check works for both shapes.
let locs = parseLocs(xml);
const isIndex = /<sitemapindex/i.test(xml);
if (isIndex) {
  locs = [];
  for (const child of parseLocs(xml)) {
    const childXml = await (await fetch(child, { headers: { 'user-agent': UA } })).text();
    locs.push(...parseLocs(childXml));
  }
  console.log(`# sitemap index followed: ${locs.length} URLs`);
}

if (locs.length === 0) {
  console.error('');
  console.error('FAIL: the sitemap produced no URLs. Either it is empty or the format changed.');
  process.exit(1);
}

console.log(`# urls: ${locs.length}`);

const results = new Array(locs.length);
let idx = 0;

async function worker() {
  while (idx < locs.length) {
    const i = idx++;
    results[i] = { url: locs[i], ...(await statusOf(fetchTarget(locs[i]))) };
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, worker));

const bad = results.filter((r) => r.status !== 200);

// The sitemap must only advertise its OWN host. A URL on another host is a
// copy-paste bug -- it happens -- and it is invisible unless something checks.
const wrongHost = results.filter((r) => {
  try {
    return new URL(r.url).host !== EXPECT_HOST;
  } catch {
    return false;
  }
});

const byStatus = {};
for (const r of bad) byStatus[r.status] = (byStatus[r.status] || 0) + 1;

console.log('');
console.log(`# 200: ${results.length - bad.length}/${results.length}`);
if (bad.length) console.log(`# non-200 by status: ${JSON.stringify(byStatus)}`);

let fail = 0;

if (bad.length) {
  console.error('');
  console.error(`FAIL: ${bad.length} sitemap URL(s) do not answer 200.`);
  for (const r of bad) {
    const extra = r.location ? ` -> ${r.location}` : r.error ? ` (${r.error})` : '';
    console.error(`    ${r.status} ${r.url}${extra}`);
  }
  console.error('');
  console.error('  A sitemap entry must be a URL that serves the content it promises.');
  console.error('  If the page 404s, the sitemap query and the page gate disagree --');
  console.error('  match the filters. If the page redirects, it is not a page: do not list it.');
  fail = 1;
}

if (wrongHost.length) {
  console.error('');
  console.error(`FAIL: ${wrongHost.length} sitemap URL(s) do not point at ${EXPECT_HOST}.`);
  for (const r of wrongHost) console.error(`    ${r.url}`);
  fail = 1;
}

console.log('');
if (fail) {
  console.error('RESULT: FAILED. The sitemap advertises URLs that do not serve 200.');
  process.exit(1);
}
console.log(`RESULT: PASSED. ${results.length} sitemap URLs all answer 200.`);
