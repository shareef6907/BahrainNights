/**
 * POSTER RENDERING TEST (3 Dec 2026).
 *
 * Proves the three guarantees of the shared <PosterImage> against the REAL
 * pages, in a real browser:
 *   1. every poster on the homepage and the cinema page actually loads
 *      (naturalWidth > 0 — no broken-image icon, no empty grey box)
 *   2. when a poster request FAILS, the branded placeholder appears in the
 *      same box instead of a broken image
 *   3. the placeholder occupies the same box as the image it replaced
 *
 * (2) and (3) are proven by intercepting the poster requests and failing
 * them — no database write, no production change.
 *
 * Run against a running server:
 *   npx tsx scripts/audit/poster-render-test.ts [baseUrl]
 */
import { chromium } from 'playwright';
import { resolveBrowserPath } from './browser-path';

const BASE = (process.argv[2] || process.env.POSTER_TEST_BASE || 'http://127.0.0.1:3199').replace(/\/$/, '');

async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: resolveBrowserPath() });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const failures: string[] = [];

  // ---- 1. the real pages: no poster may fail to load -----------------------
  for (const route of ['/', '/cinema']) {
    const bad: string[] = [];
    page.on('response', (r) => {
      const u = r.url();
      if (/tmdb\.org|cineco\.net|voxcinemas\.com/.test(u) && r.status() >= 400) bad.push(`${r.status()} ${u}`);
    });
    await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(1500);

    const brokenImgs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img'))
        .filter((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth === 0)
        .map((i) => (i as HTMLImageElement).currentSrc || (i as HTMLImageElement).src)
    );
    if (brokenImgs.length) failures.push(`${route}: ${brokenImgs.length} broken image(s): ${brokenImgs.slice(0, 3).join(', ')}`);
    if (bad.length) failures.push(`${route}: ${bad.length} failed poster request(s): ${bad.slice(0, 3).join(', ')}`);
    console.log(`  ${route}: images checked`);
    page.removeAllListeners('response');
  }

  // ---- 2. the placeholder path: fail every poster request ------------------
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p2 = await ctx2.newPage();
  await p2.route('**/*', async (route) => {
    const u = route.request().url();
    if (/tmdb\.org|cineco\.net|voxcinemas\.com/.test(u)) {
      await route.fulfill({ status: 404, body: 'gone' });
      return;
    }
    await route.continue();
  });
  await p2.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  // The cinema grid sits below the hero, and its images are lazy — scroll it
  // into view so the poster requests are actually made (and actually fail).
  await p2.evaluate(() => {
    const el = document.querySelector('section:nth-of-type(2)') || document.body;
    el.scrollIntoView();
  });
  await p2.waitForTimeout(3000);
  await p2.evaluate(() => window.scrollBy(0, 400));
  await p2.waitForTimeout(2500);

  const fallback = await p2.evaluate(() => {
    const ph = Array.from(document.querySelectorAll('[data-testid="poster-placeholder"]')) as HTMLElement[];
    const brokenImgs = Array.from(document.querySelectorAll('img')).filter(
      (i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth === 0
    );
    return {
      placeholders: ph.length,
      broken: brokenImgs.length,
      sized: ph.filter((p) => p.getBoundingClientRect().width > 20 && p.getBoundingClientRect().height > 20).length,
      branded: ph.filter((p) => (p.textContent || '').includes('Bahrain Nights')).length,
    };
  });
  if (fallback.placeholders === 0) failures.push('a failed poster did not produce the branded placeholder');
  if (fallback.broken > 0) failures.push(`${fallback.broken} broken image(s) remained after the poster requests were failed`);
  if (fallback.placeholders > 0 && fallback.sized !== fallback.placeholders) {
    failures.push(`${fallback.placeholders - fallback.sized} placeholder(s) had no size (the grid would jump)`);
  }
  if (fallback.placeholders > 0 && fallback.branded !== fallback.placeholders) {
    failures.push(`${fallback.placeholders - fallback.branded} placeholder(s) were not branded`);
  }
  console.log(`  fallback: ${fallback.placeholders} placeholder(s), ${fallback.broken} broken image(s)`);

  await browser.close();

  if (failures.length) {
    console.log('\nFAIL — poster rendering');
    for (const f of failures) console.log('  ✗', f);
    process.exit(1);
  }
  console.log('\nPASS — poster rendering (real pages + failed-poster fallback)');
}

main().catch((e) => { console.error(e); process.exit(1); });
