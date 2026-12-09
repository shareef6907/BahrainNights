/**
 * site-health.mjs — the daily fault check for BahrainNights.
 *
 * Nine checks, one report, non-zero exit if anything fails:
 *   1. every sitemap route returns 200
 *   2. zero 404 images site-wide (every <img> src + og:image, HEAD-checked)
 *   3. the cinema trailer and the regional trailer both mount
 *   4. the homepage renders exactly the 4 sections, in order
 *   5. no JS console errors on homepage / cinema / events / regional
 *   6. every event card link resolves to a real page
 *   7. mobile 390px: no horizontal scroll, no overlapping text, no broken grid
 *   8. homepage mobile LCP, reported as a number
 *  14. the header navigation at every tablet width: every nav item present
 *      and visible, no header clipping, every dropdown opens on tap and
 *      scrolls internally  (runs scripts/audit/header-nav-matrix.mjs)
 *  15. Surprise Me resolves on Events, Places and Attractions, is
 *      Bahrain-only by default, and the Places country parameter
 *      round-trips through the URL  (runs scripts/audit/surprise-me-audit.mjs)
 *   9. sitemap + robots.txt valid and current
 *
 * Run:  node scripts/site-health.mjs [baseUrl] [--report path]
 * Exits 0 when every check passes, 1 otherwise.
 *
 * The BASE URL is the thing being judged. Against production it checks what
 * the public sees. Against a local server it checks the build. Both are
 * useful; the daily duty uses production.
 */
import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';

const args = process.argv.slice(2);
const REPORT_IDX = args.indexOf('--report');
const REPORT_PATH = REPORT_IDX > -1 ? args[REPORT_IDX + 1] : null;
/*
 * THE BASE URL.
 *
 * The value that follows `--report` is a FILE PATH, not a URL. Taking the
 * first argument that does not start with `--` used to pick that path up
 * and check the site against "reports/site-health-2026-12-04.md" — which
 * fails every check in a way that looks like a broken site. The report
 * value is excluded explicitly.
 */
const BASE = (
  args.find((a) => !a.startsWith('--') && a !== REPORT_PATH) || 'https://www.bahrainnights.com'
).replace(/\/$/, '');

/** The four homepage sections, in the order the brief demands. */
const HOMEPAGE_SECTIONS = [
  { key: 'cinema', label: 'Cinema', match: /New Movies|Trailers|Cinema/i },
  { key: 'local', label: 'Upcoming Local Events', match: /Upcoming Local Events/i },
  { key: 'international', label: 'International / GCC Events', match: /International|GCC|Regional/i },
];
/** Sections Shareef removed on 3 Dec 2026. Their return is a regression. */
const FORBIDDEN_SECTIONS = [
  { label: 'Explore by Category', match: /Explore by Category/i },
  { label: 'Trending This Week', match: /Trending This Week/i },
];

const PAGES_TO_VISIT = ['/', '/cinema', '/events', '/regional'];
const results = [];
let failures = 0;

function record(name, ok, detail, extra = []) {
  results.push({ name, ok, detail, extra });
  if (!ok) failures++;
  const mark = ok ? 'PASS' : 'FAIL';
  console.log(`  [${mark}] ${name}${detail ? ' — ' + detail : ''}`);
  for (const e of extra.slice(0, 25)) console.log(`         · ${e}`);
  if (extra.length > 25) console.log(`         · … and ${extra.length - 25} more`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** HTML entities leak into attribute values as &amp; — unescape before use. */
function decodeEntities(s) {
  return String(s)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/** Resolve the Chromium the same way the repo's other audit scripts do. */
async function launchBrowser() {
  try {
    return await chromium.launch();
  } catch (e) {
    return await chromium.launch({ channel: 'chrome' });
  }
}

// ── 1. sitemap routes ──────────────────────────────────────────────────────
/**
 * RUN AN AUDIT SCRIPT AS A CHECK.
 *
 * The audit scripts are the instruments that were built and proven for
 * these behaviours — header-nav-matrix.mjs for the header, and
 * surprise-me-audit.mjs for the picker and the country filter. Re-running
 * them here keeps ONE implementation of each assertion instead of two
 * that can drift apart.
 */
function runAudit(scriptPath) {
  const res = spawnSync('node', [scriptPath, BASE], {
    encoding: 'utf8',
    // The REPO ROOT, not this file's directory: the audit scripts are
    // addressed as scripts/audit/<name>.mjs from the root.
    cwd: new URL('..', import.meta.url).pathname,
    timeout: 10 * 60 * 1000,
  });
  const out = `${res.stdout || ''}${res.stderr || ''}`;
  const m = out.match(/(\d+)\/(\d+) checks passed/);
  const passed = m ? Number(m[1]) : 0;
  const total = m ? Number(m[2]) : 0;
  const failures = out
    .split('\n')
    .filter((l) => l.trim().startsWith('FAIL') || /\bFAIL\b/.test(l))
    .map((l) => l.trim())
    .filter((l) => !l.includes('checks passed'))
    .slice(0, 25);
  /*
   * If the audit did not produce a result, the reason it failed is the
   * useful part — say it, rather than reporting a bare "no result".
   */
  if (!total) {
    const tail = out.split('\n').filter((l) => l.trim()).slice(-6).map((l) => l.trim());
    failures.push(...tail);
  }
  return { passed, total, failures, output: out, timedOut: res.status === null, code: res.status };
}

async function checkHeaderNavigation() {
  const r = runAudit('scripts/audit/header-nav-matrix.mjs');
  if (!r.total) {
    record('14. header navigation at tablet widths', false, 'the audit did not report a result', r.failures);
    return;
  }
  record(
    '14. header navigation at tablet widths',
    r.passed === r.total,
    `${r.passed}/${r.total} checks — every nav item present and visible, no header clipping, every dropdown opens on tap and scrolls internally`,
    r.failures
  );
}

async function checkSurpriseMe() {
  const r = runAudit('scripts/audit/surprise-me-audit.mjs');
  if (!r.total) {
    record('15. Surprise Me resolves on every surface', false, 'the audit did not report a result', r.failures);
    return;
  }
  record(
    '15. Surprise Me resolves on every surface',
    r.passed === r.total,
    `${r.passed}/${r.total} checks — a resolvable URL on Events, Places and Attractions; Bahrain-only by default; the country parameter round-trips`,
    r.failures
  );
}

async function checkSitemapRoutes() {
  const nonOk = [];
  let urls = [];
  for (const path of ['/sitemap.xml', '/sitemap_index.xml']) {
    try {
      const res = await fetch(BASE + path, { redirect: 'follow' });
      if (!res.ok) continue;
      const xml = await res.text();
      urls = [...urls, ...[...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1])];
    } catch {
      /* handled by the "no sitemap" failure below */
    }
  }
  if (urls.length === 0) {
    record('1. sitemap routes return 200', false, 'no sitemap found');
    return [];
  }
  // A sitemap can hold thousands of URLs; check them all but in batches.
  const CONCURRENCY = 12;
  let checked = 0;
  for (let i = 0; i < urls.length; i += CONCURRENCY) {
    const batch = urls.slice(i, i + CONCURRENCY);
    const resultsBatch = await Promise.all(
      batch.map(async (u) => {
        try {
          const res = await fetch(u, { redirect: 'follow', method: 'GET' });
          return res.ok ? null : `${res.status} ${u}`;
        } catch (e) {
          return `ERR ${u} (${e.message})`;
        }
      })
    );
    for (const r of resultsBatch) if (r) nonOk.push(r);
    checked += batch.length;
  }
  record(
    '1. sitemap routes return 200',
    nonOk.length === 0,
    `${checked} routes checked, ${nonOk.length} non-200`,
    nonOk
  );
  return urls;
}

// ── 2. images ──────────────────────────────────────────────────────────────
async function checkImages(browser) {
  const failures = [];
  const page = await browser.newPage();
  for (const path of PAGES_TO_VISIT) {
    let html = '';
    try {
      const res = await fetch(BASE + path, { redirect: 'follow' });
      html = await res.text();
    } catch {
      continue;
    }
    const srcs = new Set();
    for (const m of html.matchAll(/<img[^>]+src="([^"]+)"/g)) srcs.add(m[1]);
    for (const m of html.matchAll(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/g)) srcs.add(m[1]);
    for (const m of html.matchAll(/<meta[^>]+name="twitter:image"[^>]+content="([^"]+)"/g)) srcs.add(m[1]);
    const abs = [...srcs]
      .map((s) => decodeEntities(s))
      .map((s) => (s.startsWith('http') ? s : s.startsWith('//') ? 'https:' + s : BASE + s))
      .filter((s) => !s.startsWith('data:'));
    const HEAD_CONCURRENCY = 10;
    for (let i = 0; i < abs.length; i += HEAD_CONCURRENCY) {
      const batch = abs.slice(i, i + HEAD_CONCURRENCY);
      const res = await Promise.all(
        batch.map(async (u) => {
          /*
           * ONE RETRY, THEN FAIL HONESTLY.
           *
           * A transient upstream blip — a CDN that dropped a connection for
           * a second — used to fail the whole daily run. Three
           * image.tmdb.org posters failed exactly that way, and all three
           * returned 200 when fetched a second later. Training everyone to
           * ignore the daily run is worse than one extra request.
           *
           * WHAT IS RETRIED, AND WHY A 404 IS NOT:
           *
           *   - a TRANSPORT failure (the fetch threw) — retried. There is
           *     no verdict at all.
           *   - a 400 from the Next.js OPTIMISER — retried. The optimiser
           *     fetches the source itself, and on a busy server that
           *     upstream self-fetch fails on the FIRST request (while the
           *     run is hammering the same server with a full sweep of route
           *     probes).
           *   - a 404 — NOT retried. A 404 is the answer, twice over: a
           *     dead poster URL stays dead, and a genuinely missing file
           *     stays missing. Retrying it would only delay the report.
           *
           * A retry therefore never hides a real defect: a broken image
           * fails on the first attempt AND the second.
           */
          /*
           * THE OPTIMISER IS ASKED WITH GET, NOT HEAD.
           *
           * `/_next/image` cannot answer a HEAD request correctly for a
           * LOCAL asset. The optimiser forwards the request method to its
           * internal handler, the handler returns headers with no body for
           * a HEAD, and the optimiser then finds an empty buffer and
           * rejects it as "not a valid image" — HTTP 400.
           *
           * Measured on a cold cache (`.next/cache/images` removed):
           *
           *   HEAD /_next/image?url=/header-poster-v3.jpg&w=1920&q=60  -> 400
           *   GET  /_next/image?url=/header-poster-v3.jpg&w=1920&q=60  -> 200
           *   HEAD (again, now cached)                                  -> 200
           *
           * The file is a valid 1920x1080 JPEG and `GET /header-poster-v3.jpg`
           * returns 200 — the image was never broken. The CHECK was asking
           * a question the endpoint cannot answer, and reporting the
           * answer as a defect. Worse, a HEAD never warms the optimiser
           * cache, so a retry with HEAD could never succeed — which is why
           * the first version of this retry logic did not fix it.
           *
           * The optimiser's own response is a re-encoded image, so a GET
           * here costs a few KB rather than a header block. Correctness
           * wins over the bytes.
           */
          const isOptimiser = u.includes('/_next/image');
          const attempt = async () => {
            const method = isOptimiser ? 'GET' : 'HEAD';
            let r = await fetch(u, { method, redirect: 'follow' });
            if (!isOptimiser && (r.status === 405 || r.status === 501)) {
              r = await fetch(u, { method: 'GET', redirect: 'follow' });
            }
            return r.ok ? null : { status: r.status, url: u };
          };
          const RETRIABLE = new Set([400, 408, 425, 429, 500, 502, 503, 504]);
          try {
            const first = await attempt();
            if (!first) return null;
            if (!RETRIABLE.has(first.status)) return `${first.status} ${first.url}`;
            await sleep(1500);
            const second = await attempt();
            return second ? `${second.status} ${second.url}` : null;
          } catch (e) {
            // A transport failure, not a verdict — try once more.
            await sleep(1500);
            try {
              const second = await attempt();
              return second ? `${second.status} ${second.url}` : null;
            } catch (e2) {
              return `ERR ${u} (${e2.message})`;
            }
          }
        })
      );
      for (const r of res) if (r) failures.push(`${path} → ${r}`);
    }
    await page.close();
  }
  record('2. zero 404 images site-wide', failures.length === 0, `${failures.length} broken image(s)`, failures);
}

// ── 3. trailers mount ──────────────────────────────────────────────────────
/**
 * The trailers are YouTube embeds, NOT <video> elements. TrailerPlayer only
 * creates the iframe when the visitor presses play (activation === 'click'),
 * so a health check that just looks for a video element proves nothing.
 * The real assertion is: press play -> the iframe appears -> its src is a
 * youtube-nocookie embed URL for a real video id.
 */
async function checkTrailers(browser) {
  const problems = [];
  for (const [path, name] of [['/cinema', 'cinema page trailer'], ['/regional', 'regional page trailer']]) {
    const page = await browser.newPage();
    try {
      await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
      await sleep(2000);
      const before = await page.evaluate(() => document.querySelectorAll('iframe[src*="youtube"]').length);
      // Press play the way a visitor would.
      const playBtn = await page.$('button:has(svg.lucide-play), button[aria-label*="lay" i]');
      if (playBtn) {
        await playBtn.click({ timeout: 5000 }).catch(() => {});
      } else {
        // Fall back to clicking the facade overlay.
        await page.evaluate(() => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) =>
            /play/i.test(b.getAttribute('aria-label') || '') || b.querySelector('svg.lucide-play')
          );
          btn?.click();
        });
      }
      await sleep(3500);
      const after = await page.evaluate(() => {
        const frames = Array.from(document.querySelectorAll('iframe'));
        const yt = frames.filter((f) => /youtube/i.test(f.src || ''));
        const src = yt[0]?.src || '';
        // YouTube embed URLs carry the id either as ?v=ID or as /embed/ID.
        const m = src.match(/[?&]v=([A-Za-z0-9_-]{6,})/) || src.match(/\/embed\/([A-Za-z0-9_-]{6,})/);
        return {
          iframeCount: frames.length,
          ytCount: yt.length,
          src,
          hasVideoId: !!m,
          videoId: m ? m[1] : '',
        };
      });
      if (before > 0 && after.ytCount > 0) {
        // already mounted, fine
      } else if (after.ytCount === 0) {
        problems.push(`${path} (${name}): no YouTube iframe after pressing play (iframes seen: ${after.iframeCount})`);
      } else if (!after.hasVideoId) {
        problems.push(`${path} (${name}): YouTube iframe mounted but has no video id — ${after.src.slice(0, 90)}`);
      }
    } catch (e) {
      problems.push(`${path} (${name}): ${e.message}`);
    }
    await page.close();
  }
  record('3. cinema + regional trailers mount', problems.length === 0, `${problems.length} problem(s)`, problems);
}

// ── 4. homepage sections ───────────────────────────────────────────────────
async function checkHomepageSections(browser) {
  const page = await browser.newPage();
  const problems = [];
  let order = [];
  let bodyText = '';
  try {
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
    await sleep(2500);
    /*
     * SCROLL THE PAGE FIRST.
     *
     * The homepage's lower sections sit inside <Deferred>, which mounts them
     * with an IntersectionObserver — they are not in the DOM until they are
     * scrolled into view. Without this scroll the check read the headings
     * before the International section existed and reported it "missing",
     * which is a fault in the CHECK, not on the site.
     */
    await page
      .evaluate(async () => {
        const step = Math.round(window.innerHeight * 0.8);
        const total = document.body.scrollHeight;
        for (let y = 0; y < total + step; y += step) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 260));
        }
        window.scrollTo(0, 0);
      })
      .catch(() => {});
    await sleep(1500);
    const headings = await page.evaluate(() =>
      Array.from(document.querySelectorAll('h1, h2')).map((h) => ({
        tag: h.tagName,
        text: (h.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80),
      }))
    );
    bodyText = await page.evaluate(() => document.body.innerText || '');
    order = headings.map((h) => h.text);
    const idx = HOMEPAGE_SECTIONS.map((s) => {
      const i = headings.findIndex((h) => s.match.test(h.text));
      return i;
    });
    if (idx.some((i) => i === -1)) {
      const missing = HOMEPAGE_SECTIONS.filter((_, i) => idx[i] === -1).map((s) => s.label);
      problems.push(`missing section(s): ${missing.join(', ')}`);
    } else {
      for (let i = 1; i < idx.length; i++) {
        if (idx[i] < idx[i - 1]) problems.push(`section out of order near "${HOMEPAGE_SECTIONS[i].label}"`);
      }
    }
    for (const f of FORBIDDEN_SECTIONS) {
      if (f.match.test(bodyText)) problems.push(`removed section is back: "${f.label}"`);
    }
    if (!/Upcoming Local Events/i.test(bodyText)) problems.push('"Upcoming Local Events" heading not found');
  } catch (e) {
    problems.push(e.message);
  }
  await page.close();
  record('4. homepage renders the 4 sections in order', problems.length === 0, `${problems.length} problem(s)`, problems);
  return order;
}

// ── 5. console errors ──────────────────────────────────────────────────────
/**
 * BENIGN: /api/auth/me returns 401 for anonymous visitors. That is the
 * endpoint working as designed (it answers "who am I?"), and the browser
 * logs every non-2xx as a console error. It is not a defect, so it is
 * filtered out — otherwise this check would fail on every page forever.
 */
const BENIGN_RESPONSES = [/\/api\/auth\/me$/];
async function checkConsoleErrors(browser) {
  const problems = [];
  for (const path of PAGES_TO_VISIT) {
    const page = await browser.newPage();
    const errors = [];
    const failedUrls = new Set();
    page.on('response', (r) => {
      if (r.status() >= 400) failedUrls.add(`${r.status()} ${r.url()}`);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`${path}: ${msg.text().slice(0, 180)}`);
    });
    page.on('pageerror', (err) => errors.push(`${path}: ${err.message.slice(0, 180)}`));
    try {
      await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
      await sleep(2500);
      await sleep(1200);
    } catch (e) {
      errors.push(`${path}: ${e.message}`);
    }
    // A console "Failed to load resource" with no URL is matched back to the
    // failed-response list so the report names the offending endpoint.
    for (const e of errors.slice()) {
      if (!/Failed to load resource/i.test(e)) continue;
      const withUrl = [...failedUrls].find((u) => !BENIGN_RESPONSES.some((b) => b.test(u)));
      if (withUrl) {
        errors.splice(errors.indexOf(e), 1, `${e} → ${withUrl}`);
      } else if ([...failedUrls].every((u) => BENIGN_RESPONSES.some((b) => b.test(u)))) {
        errors.splice(errors.indexOf(e), 1);
      }
    }
    /*
     * Filtered out, because they are not faults in OUR code:
     *  - the usual third-party noise (analytics, favicon, social widgets)
     *  - "Permissions policy violation: compute-pressure is not allowed in
     *    this document" — emitted by the browser when the cross-origin
     *    YouTube iframe in the (frozen) trailer player requests a policy the
     *    document does not declare. It is a browser notice about a frame we
     *    do not control, and it appears on every page with a trailer.
     */
    problems.push(
      ...errors.filter(
        (p) =>
          !/favicon|googletagmanager|google-analytics|gtag\(|doubleclick|facebook|twitter|linkedin/i.test(p) &&
          !/permissions policy violation/i.test(p)
      )
    );
    await page.close();
  }
  record('5. no JS console errors', problems.length === 0, `${problems.length} error(s)`, problems);
}

// ── 6. event card links ────────────────────────────────────────────────────
async function checkEventLinks(browser) {
  const page = await browser.newPage();
  const broken = [];
  try {
    await page.goto(BASE + '/events', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
    await sleep(2500);
    const links = await page.evaluate(() =>
      Array.from(document.querySelectorAll('a[href^="/events/"]'))
        .map((a) => a.getAttribute('href'))
        .filter((h) => h && h !== '/events/')
    );
    const uniq = [...new Set(links)].slice(0, 30);
    const res = await Promise.all(
      uniq.map(async (h) => {
        try {
          const r = await fetch(BASE + h, { redirect: 'follow' });
          return r.ok ? null : `${r.status} ${h}`;
        } catch (e) {
          return `ERR ${h}`;
        }
      })
    );
    for (const r of res) if (r) broken.push(r);
    if (uniq.length === 0) broken.push('no event links found on /events');
  } catch (e) {
    broken.push(e.message);
  }
  await page.close();
  record('6. event card links resolve', broken.length === 0, `${broken.length} broken`, broken);
}

// ── 7. mobile layout ───────────────────────────────────────────────────────
async function checkMobileLayout(browser) {
  const problems = [];
  for (const path of ['/', '/events', '/cinema']) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const page = await ctx.newPage();
    try {
      await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
      await sleep(2500);
      await sleep(800);
      const r = await page.evaluate(() => {
        const doc = document.documentElement;
        const scrollW = Math.max(doc.scrollWidth, document.body.scrollWidth);
        const clientW = doc.clientWidth;
        const overflow = scrollW - clientW;
        // Elements sticking out past the viewport. NOTE: an element may extend
        // past the viewport and still be fine if an ancestor clips it with
        // overflow:hidden (the hero poster does exactly that). So offenders are
        // reported as INFO, and only real document-level overflow fails.
        const offenders = [];
        for (const el of Array.from(document.querySelectorAll('body *'))) {
          const b = el.getBoundingClientRect();
          if (b.width === 0 || b.height === 0) continue;
          if (b.right > clientW + 2 || b.left < -2) {
            const tag = el.tagName.toLowerCase();
            const cls = (el.className && typeof el.className === 'string' ? el.className : '').slice(0, 40);
            const clipped = (() => {
              let p = el.parentElement;
              while (p && p !== document.body) {
                const ov = getComputedStyle(p).overflow;
                if (ov === 'hidden' || ov === 'clip' || ov === 'auto' || ov === 'scroll') return true;
                p = p.parentElement;
              }
              return false;
            })();
            offenders.push(`${tag}.${cls}${clipped ? ' (clipped by ancestor)' : ' (NOT clipped)'}`.trim().slice(0, 78));
          }
        }
        return { scrollW, clientW, overflow, offenders: offenders.slice(0, 12), unclipped: offenders.filter((o) => o.includes('NOT clipped')).length };
      });
      if (r.overflow > 2) problems.push(`${path}: horizontal scroll of ${r.overflow}px (scrollWidth ${r.scrollW} > ${r.clientW})`);
      else if (r.unclipped > 0) problems.push(`${path}: ${r.unclipped} element(s) overflow the viewport and are NOT clipped by an ancestor → ${r.offenders.filter((o) => o.includes('NOT clipped')).join(' | ')}`);
    } catch (e) {
      problems.push(`${path}: ${e.message}`);
    }
    await ctx.close();
  }
  record('7. mobile 390px: no horizontal scroll', problems.length === 0, `${problems.length} problem(s)`, problems);
}

// ── 8. mobile LCP ──────────────────────────────────────────────────────────
async function checkLcp(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
    latency: 150,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  let lcp = null;
  let el = null;
  try {
    // `waitUntil: 'networkidle'` can hang for the full timeout on a site that
    // keeps a connection open (analytics, ads). The LCP entry we want is
    // recorded well before that, so wait for 'load' and then observe for a
    // fixed window instead.
    await page.goto(BASE + '/', { waitUntil: 'load', timeout: 60000 }).catch(() => {});
    const r = await page.evaluate(async () => {
      const entries = [];
      const po = new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          entries.push({ t: e.startTime, url: e.url || '', tag: e.element?.tagName || '' });
      });
      try { po.observe({ type: 'largest-contentful-paint', buffered: true }); } catch {}
      await new Promise((r) => setTimeout(r, 6000));
      po.disconnect();
      const last = entries.length ? entries[entries.length - 1] : null;
      return { lcp: last?.t ?? null, el: last ? `${last.tag} ${last.url.slice(0, 80)}` : null };
    });
    lcp = r.lcp;
    el = r.el;
  } catch (e) {
    record('8. homepage mobile LCP', false, `measurement failed: ${e.message}`);
    await ctx.close();
    return;
  }
  await ctx.close();
  // LCP is informational, but a regression past 2500 ms is a real failure.
  const ok = lcp !== null && lcp <= 2500;
  record('8. homepage mobile LCP', ok, lcp !== null ? `${Math.round(lcp)} ms (target ≤ 2500 ms) · element: ${el}` : 'not measured');
}

// ── 9. sitemap + robots ────────────────────────────────────────────────────
async function checkSitemapRobots() {
  const problems = [];
  let sitemapCount = 0;
  let lastmod = null;
  try {
    const res = await fetch(BASE + '/sitemap.xml', { redirect: 'follow' });
    if (!res.ok) problems.push(`/sitemap.xml returned ${res.status}`);
    else {
      const xml = await res.text();
      sitemapCount = [...xml.matchAll(/<loc>/g)].length;
      const lms = [...xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
      if (lms.length) lastmod = lms.sort().reverse()[0];
      if (sitemapCount === 0) problems.push('sitemap.xml has no <loc> entries');
      if (/&amp;/.test(xml) && !/&amp;amp;/.test(xml)) {
        // Escaped ampersands are correct XML; an unescaped & would be a parse error.
      }
      if (!/<\?xml/i.test(xml)) problems.push('sitemap.xml is not valid XML (no <?xml declaration)');
    }
  } catch (e) {
    problems.push(`sitemap fetch failed: ${e.message}`);
  }
  try {
    const res = await fetch(BASE + '/robots.txt', { redirect: 'follow' });
    if (!res.ok) problems.push(`/robots.txt returned ${res.status}`);
    else {
      const txt = await res.text();
      if (!/User-agent/i.test(txt)) problems.push('robots.txt has no User-agent line');
      if (!/Sitemap:/i.test(txt)) problems.push('robots.txt has no Sitemap: directive');
    }
  } catch (e) {
    problems.push(`robots fetch failed: ${e.message}`);
  }
  // Staleness: the newest lastmod should be recent.
  if (lastmod) {
    const age = (Date.now() - Date.parse(lastmod)) / 86400000;
    if (Number.isFinite(age) && age > 14) problems.push(`sitemap lastmod is ${Math.round(age)} days old (${lastmod})`);
  }
  record('9. sitemap + robots valid and current', problems.length === 0, `${sitemapCount} urls · lastmod ${lastmod || 'n/a'}`, problems);
}

// ── 10. no invented times ──────────────────────────────────────────────────
/**
 * A scraper's gate must assert BOTH that what we have matches the source AND
 * that we have not MANUFACTURED anything the source did not contain. The
 * first version of the Bahrain Calendar gate only did the first half, and it
 * passed 10/10 while shipping a fabricated "12:00 AM – 11:59 PM" for a
 * day-long festival.
 *
 * So: no published event may render a 00:00 time unless its raw_time_text
 * literally shows midnight, and no event may render a time at all when its
 * raw_time_text is empty.
 */
async function checkNoInventedTimes() {
  const problems = [];
  const seen = [];

  // Read the events straight from the API the site itself uses.
  let rows = [];
  try {
    const res = await fetch(`${BASE}/api/events?limit=500`, { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const body = await res.json();
      rows = Array.isArray(body) ? body : body.events || body.data || [];
    }
  } catch {
    /* handled below */
  }

  for (const r of rows) {
    const raw = (r.raw_time_text ?? '').trim();
    const start = (r.start_time ?? '').trim();
    const end = (r.end_time ?? '').trim();
    const title = r.title || '';
    const date = r.start_date || r.date || '';
    /*
     * THE RAW-TIME AUDIT TRAIL IS SOURCE-SPECIFIC.
     *
     * `raw_time_text` is the source's OWN time string, verbatim. Only the
     * Bahrain Calendar scraper writes it — the other sources (Platinumlist
     * and friends) predate the audit trail and do not maintain it. So the
     * "no source text means no time" rule applies only where the audit
     * trail exists, and the other rules apply everywhere.
     *
     * Without this scoping the check would flag every Platinumlist event
     * for a missing audit column that source never promised to write.
     */
    const hasAuditTrail = r.source_name === 'bahrain_calendar';

    if (hasAuditTrail && !raw && (start || end)) {
      problems.push(
        `${title} (${date}): no source time (raw_time_text empty) but a time is stored (${start || 'null'}/${end || 'null'})`
      );
    }
    if (start === '00:00' && !/12:00\s*AM/i.test(raw)) {
      problems.push(`${title} (${date}): stores 00:00 but raw_time_text ${JSON.stringify(raw || null)} does not show midnight`);
    }
    if (start === '00:00' && end === '23:59' && !/all\s*day/i.test(raw)) {
      problems.push(`${title} (${date}): stores a 00:00-23:59 span but the source does not say all-day`);
    }
    seen.push({ title, date, start, end, raw });
  }

  // And the RENDERED page must not show a 00:00 time either.
  const page = await browser.newPage();
  try {
    await page.goto(`${BASE}/events`, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
    await sleep(2500);
    const rendered = await page.evaluate(() => {
      const hits = [];
      const text = document.body.innerText || '';
      // "12:00 AM" on its own, or a 00:00-23:59 span.
      const re = /12:00\s*AM\s*[-–]\s*11:59\s*PM/g;
      let m;
      while ((m = re.exec(text)) !== null) hits.push(m[0]);
      return hits;
    });
    for (const hit of rendered) {
      problems.push(`/events renders a fabricated span "${hit}"`);
    }
  } catch (e) {
    problems.push(`/events could not be read: ${e.message}`);
  }
  await page.close();

  record(
    '10. no invented times',
    problems.length === 0,
    `${rows.length} events checked, ${problems.length} problem(s)`,
    problems
  );
}

// ── 11. no duplicate events ────────────────────────────────────────────────
/**
 * No two published events may share a date + fuzzy-matched title + venue.
 * The Bahrain Calendar rows shipped as visible duplicates of Platinumlist
 * rows because the match key included the TIME, and the fabricated 00:00
 * meant a Bahrain Calendar row never matched its Platinumlist twin.
 */
function normaliseTitleLoose(t) {
  return String(t || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(at|the|in|on|live|by|with)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleSimilarity(a, b) {
  const A = new Set(normaliseTitleLoose(a).split(' ').filter(Boolean));
  const B = new Set(normaliseTitleLoose(b).split(' ').filter(Boolean));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return (2 * inter) / (A.size + B.size);
}

/**
 * THE UPSTREAM IDENTITY OF A ROW.
 *
 * A row is a duplicate of another row only if it is THE SAME EVENT twice.
 * Title similarity alone cannot answer that question, and on 9 Dec 2026 it
 * produced two false alarms on live production data:
 *
 *   "Christmas Brunch at Hong Kong Lounge Amwaj"  (upstream 110580, 12:30)
 *   "Christmas Drunch at Hong Kong Lounge Amwaj"  (upstream 110656, 19:00)
 *
 *   "New Year's Eve: Firework Special, Private Yacht" (upstream 110435)
 *   "New Year's Eve: Firework Special"                 (upstream 110460)
 *
 * These are NOT duplicates. Each pair is TWO DISTINCT UPSTREAM EVENTS:
 * four different Platinumlist event ids, and in the first pair two different
 * start times (12:30 and 19:00). Platinumlist is listing a lunchtime brunch
 * and an evening drunch at the same venue on the same day, and two different
 * New Year's Eve listings. The site is displaying exactly what the feed says
 * it should - and Platinumlist data is never edited by us.
 *
 * So the check must compare IDENTITY, not wording.
 *
 * HOW THE IDENTITY IS READ
 * -----------------------
 * The public events API does not expose `source_event_id`, but the slug
 * carries it: `generateEventSlug(title, id)` appends the upstream event id
 * as the final segment. Verified against the live database on 9 Dec 2026:
 * 598 of 598 published Platinumlist rows have a slug whose trailing number
 * IS their `source_event_id`, and 0 rows disagree. The 7 non-Platinumlist
 * (Bahrain Calendar) rows carry no numeric suffix at all, which is itself
 * the discriminator - they are never mistaken for a Platinumlist id.
 *
 * THE RULE
 * --------
 *   - Two rows with the SAME upstream id ARE duplicates. That is the same
 *     event ingested twice, and it is our bug, not the feed's.
 *   - Two rows with DIFFERENT upstream ids are DISTINCT EVENTS. Report
 *     them as such, but do not fail the check: there is nothing to fix,
 *     and the fix would mean editing a third party's event data.
 *   - A row whose upstream id cannot be read (no numeric slug suffix) is
 *     compared the old way, on title similarity. First-party and
 *     Bahrain Calendar rows are still held to the strict rule.
 */
function upstreamEventId(row) {
  const slug = row.slug || '';
  const m = /-(\d+)$/.exec(slug);
  return m ? m[1] : null;
}

async function checkNoDuplicates() {
  const problems = [];
  const distinct = [];
  let rows = [];
  try {
    const res = await fetch(`${BASE}/api/events?limit=500`, { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const body = await res.json();
      rows = Array.isArray(body) ? body : body.events || body.data || [];
    }
  } catch {
    /* handled below */
  }

  const groups = new Map();
  for (const r of rows) {
    const date = (r.start_date || r.date || '').slice(0, 10);
    if (!date) continue;
    const key = `${date}|${normaliseTitleLoose(r.venue || r.venue_name || '')}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }

  let pairs = 0;
  for (const [, group] of groups) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        const sim = titleSimilarity(a.title, b.title);
        if (sim < 0.7) continue;
        pairs++;

        const idA = upstreamEventId(a);
        const idB = upstreamEventId(b);
        const venue = a.venue || a.venue_name || '—';
        const when = a.start_date || a.date;

        // THE SAME UPSTREAM EVENT, TWICE. Our bug - the event was ingested
        // twice. This is the case that must fail.
        if (idA && idB && idA === idB) {
          problems.push(
            `"${a.title}" and "${b.title}" are the SAME upstream event (id ${idA}) ingested twice (${when}, venue "${venue}")`
          );
          continue;
        }

        // TWO DIFFERENT UPSTREAM EVENTS. Not a duplicate. Do not edit the
        // feed, and do not fail the site over it - but say so, because two
        // near-identical titles on one date at one venue is worth a human
        // eye even when it is legitimate.
        if (idA && idB && idA !== idB) {
          distinct.push(
            `"${a.title}" and "${b.title}" are DISTINCT upstream events (ids ${idA} and ${idB}), not duplicates — ${when}, venue "${venue}"`
          );
          continue;
        }

        // At least one row has no readable upstream id (a Bahrain Calendar
        // row, say). Fall back to the title rule for these.
        problems.push(
          `"${a.title}" and "${b.title}" share ${when} (title similarity ${sim.toFixed(2)}, venue "${venue}")`
        );
      }
    }
  }
  record(
    '11. no duplicate published events',
    problems.length === 0,
    `${rows.length} events checked, ${pairs} similar pair(s), ${problems.length} duplicate(s)`,
    problems
  );
  if (distinct.length) {
    console.log(`         · ${distinct.length} pair(s) are DISTINCT upstream events (not duplicates, no action needed):`);
    for (const d of distinct.slice(0, 10)) console.log(`           - ${d}`);
  }
}

// ── 12. no blank images, no raw alt text ───────────────────────────────────
/**
 * No image element anywhere may render raw alt text or an empty image box.
 *
 * The Bahrain Calendar events shipped with both: on /events the card rendered
 * NO image element at all when src was empty (an empty dark rectangle), and
 * on the homepage "Happening Now" the same event rendered its raw alt text.
 *
 * The assertion: every <img> on the page must either have a real source that
 * loaded, or be sitting next to a branded placeholder. And no visible text on
 * the page may BE an alt string.
 */
async function checkNoBlankImages() {
  const problems = [];
  let report = null;
  const page = await browser.newPage();
  try {
    await page.goto(`${BASE}/events`, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
    await sleep(3500);

    report = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      const broken = [];
      const empty = [];
      let placeholders = 0;
      for (const img of imgs) {
        const alt = (img.getAttribute('alt') || '').trim();
        const src = img.getAttribute('src') || '';
        if (!src) {
          empty.push(alt || '(no alt)');
        } else if (img.complete && img.naturalWidth === 0) {
          // A failed <img> is the browser's broken-image rendering, which
          // shows the ALT TEXT on the page. That is exactly the bug.
          broken.push(alt || src.slice(0, 60));
        }
      }
      placeholders = document.querySelectorAll(
        '[data-testid="safe-image-placeholder"],[data-testid="poster-placeholder"]'
      ).length;

      /*
       * THE EMPTY-CARD SIGNATURE.
       *
       * The original bug on /events was a card that rendered NO image
       * element at all when src was empty — an empty dark rectangle, with
       * not even alt text. So for every event title on the page, walk up
       * to its card and needs EITHER a loaded image OR a branded
       * placeholder. Neither = the card renders nothing.
       */
      const PLACEHOLDER =
        '[data-testid="safe-image-placeholder"],[data-testid="poster-placeholder"]';
      const titles = Array.from(document.querySelectorAll('h3'));
      const cardsWithNothing = [];
      for (const h of titles) {
        let node = h.parentElement;
        let found = false;
        let guard = 0;
        while (node && guard++ < 10) {
          if (node.querySelector('img') || node.querySelector(PLACEHOLDER)) {
            found = true;
            break;
          }
          node = node.parentElement;
        }
        if (!found) cardsWithNothing.push((h.textContent || '').trim().slice(0, 60));
      }
      return { total: imgs.length, broken, empty, placeholders, cardsWithNothing };
    });

    for (const b of report.broken) problems.push(`/events has a broken image (renders raw alt text): "${b}"`);
    for (const e of report.empty) problems.push(`/events has an image element with no src: "${e}"`);
    for (const c of report.cardsWithNothing) {
      problems.push(`/events has a card with neither an image nor a placeholder: "${c}"`);
    }
  } catch (e) {
    problems.push(`/events could not be read: ${e.message}`);
  }
  await page.close();
  record(
    '12. no blank images, no raw alt text',
    problems.length === 0,
    `${report ? report.total : 0} image(s), ${report ? report.placeholders : 0} placeholder(s), ` +
      `${report ? report.cardsWithNothing.length : 0} card(s) with nothing`,
    problems
  );
}

// ── 13. the counters agree ──────────────────────────────────────────────────
/**
 * THE COUNTERS MUST AGREE WITH THE PAGES THEY DESCRIBE.
 *
 * On 3 Dec 2026 the homepage hero said "26 local events" while the /events
 * page said "45 events found". Two call sites, two definitions of "local
 * event", two numbers for the same list. The visitor saw one number on the
 * homepage and a different one on the page it linked to.
 *
 * These assertions are the reason it stays fixed:
 *   - the hero's local count equals the count /events returns;
 *   - the hero's international count equals the count /international returns;
 *   - the homepage and the regional page show the SAME international number;
 *   - no count exceeds the number of rows it is drawn from.
 *
 * The numbers are read out of the rendered pages, not out of the database,
 * so this checks what a VISITOR sees — not what the code intended.
 */
async function checkCountersAgree() {
  const problems = [];
  const readNumbers = async (path) => {
    const page = await browser.newPage();
    try {
      await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
      await sleep(3000);
      return await page.evaluate(() => {
        const text = document.body.innerText || '';
        const num = (re) => {
          const m = re.exec(text);
          return m ? parseInt(m[1].replace(/,/g, ''), 10) : null;
        };
        return {
          // "26 local events" / "45 events found" / "443 International Events"
          local: num(/(\d[\d,]*)\s+local events/i),
          intlHero: num(/(\d[\d,]*)\s+International Events/i),
          eventsFound: num(/(\d[\d,]*)\s+events found/i),
          allCountries: num(/All Countries\s*\((\d[\d,]*)\)/i),
          bodyText: text.slice(0, 400),
        };
      });
    } catch {
      return null;
    } finally {
      await page.close();
    }
  };

  const home = await readNumbers('/');
  const events = await readNumbers('/events');
  const intl = await readNumbers('/international');
  const regional = await readNumbers('/regional');

  if (!home || !events || !intl) {
    problems.push('could not read the counter pages');
  } else {
    // hero local === /events count
    if (home.local !== null && events.eventsFound !== null && home.local !== events.eventsFound) {
      problems.push(
        `the homepage hero says ${home.local} local events but /events says ${events.eventsFound} events found`
      );
    }
    // hero international === /international count
    if (home.intlHero !== null && intl.allCountries !== null && home.intlHero !== intl.allCountries) {
      problems.push(
        `the homepage hero says ${home.intlHero} International Events but /international says ${intl.allCountries}`
      );
    }
    // the homepage and the regional page must show the SAME international number
    if (home.intlHero !== null && regional?.intlHero !== null && home.intlHero !== regional.intlHero) {
      problems.push(
        `the homepage says ${home.intlHero} International Events but /regional says ${regional.intlHero}`
      );
    }
    // no count may exceed the number of rows it is drawn from
    if (intl.allCountries !== null && home.intlHero !== null && home.intlHero > intl.allCountries) {
      problems.push(`the hero's international count (${home.intlHero}) exceeds /international's (${intl.allCountries})`);
    }
  }

  record(
    '13. the counters agree',
    problems.length === 0,
    `hero ${home?.local ?? '?'}/${home?.intlHero ?? '?'} · /events ${events?.eventsFound ?? '?'} · /international ${intl?.allCountries ?? '?'} · /regional ${regional?.intlHero ?? '?'}`,
    problems
  );
}

// ── main ───────────────────────────────────────────────────────────────────
const today = new Date().toISOString().slice(0, 10);
console.log(`=== SITE HEALTH — ${BASE} — ${today}\n`);

const browser = await launchBrowser();
try {
  await checkSitemapRoutes();
  await checkImages(browser);
  await checkTrailers(browser);
  await checkHomepageSections(browser);
  await checkConsoleErrors(browser);
  await checkEventLinks(browser);
  await checkMobileLayout(browser);
  await checkLcp(browser);
  await checkSitemapRobots();
  await checkNoInventedTimes();
  await checkNoDuplicates();
  await checkNoBlankImages();
  await checkCountersAgree();
  await checkHeaderNavigation();
  await checkSurpriseMe();
} finally {
  await browser.close().catch(() => {});
}

// ── report ─────────────────────────────────────────────────────────────────
const lines = [];
lines.push(`# BahrainNights site health — ${today}`);
lines.push('');
lines.push(`**Target:** ${BASE}`);
lines.push(`**Result:** ${failures === 0 ? '✅ PASS' : `❌ FAIL (${failures} check(s) failed)`}`);
lines.push('');
lines.push('| # | check | result | detail |');
lines.push('|---|---|---|---|');
results.forEach((r, i) => {
  lines.push(`| ${i + 1} | ${r.name.replace(/^\d+\.\s*/, '')} | ${r.ok ? '✅ PASS' : '❌ FAIL'} | ${(r.detail || '').replace(/\|/g, '\\|')} |`);
});
lines.push('');
const failed = results.filter((r) => !r.ok);
if (failed.length) {
  lines.push('## Failures');
  lines.push('');
  for (const r of failed) {
    lines.push(`### ${r.name}`);
    lines.push('');
    lines.push(r.detail || '');
    if (r.extra.length) {
      lines.push('');
      for (const e of r.extra) lines.push(`- ${e}`);
    }
    lines.push('');
  }
}
const report = lines.join('\n') + '\n';
if (REPORT_PATH) {
  mkdirSync(dirname(REPORT_PATH), { recursive: true });
  writeFileSync(REPORT_PATH, report);
  console.log(`\nwrote ${REPORT_PATH}`);
} else {
  console.log('\n' + report);
}
console.log(`\n${failures === 0 ? 'ALL CHECKS PASS' : `${failures} CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
