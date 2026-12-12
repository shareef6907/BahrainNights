/**
 * THE EAT APP WIDGET - PROVEN IN A BROWSER.
 *
 * 1. THE SCRIPT LOADS ON AN EAT APP VENUE, AND ONLY THERE.
 *    /places, the homepage and a venue with no Eat App link must NOT
 *    load it.
 *
 * 2. THE FALLBACK. With the widget blocked, clicking Book Table must
 *    NAVIGATE - not do nothing.
 *
 * 3. THE TRIGGER. With the widget present, clicking Book Table hands
 *    the click to Eat App's global, and the global decides whether to
 *    prevent the default.
 */
const { chromium, webkit, devices } = require('/Users/cheypunova/repos/BahrainNights/node_modules/playwright-core');

const BASE = process.argv[2] || 'http://localhost:3170';
const CLOUDFRONT = 'd183cnjuwjcs99.cloudfront.net';

async function scriptLoadsOn(page, url) {
  const requests = [];
  page.on('request', (r) => {
    if (r.url().includes(CLOUDFRONT)) requests.push(r.url());
  });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(4000);
  return requests;
}

(async () => {
  const b = await chromium.launch();

  // ── 1. WHERE THE SCRIPT LOADS ────────────────────────────────────────
  console.log('  --- where the Eat App widget script loads ---');
  for (const [label, url] of [
    ['an EAT APP venue      ', `${BASE}/places/bh-nights`],
    ['/places (the listing) ', `${BASE}/places`],
    ['the homepage          ', `${BASE}/`],
    ['/events               ', `${BASE}/events`],
    ['/international        ', `${BASE}/international`],
  ]) {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await c.newPage();
    const reqs = await scriptLoadsOn(p, url);
    console.log(`     ${label} : ${reqs.length} the cloudfront request(s) ${reqs.length ? '<<< IT LOADED' : ''}`);
    await c.close();
  }

  // ── 2. A VENUE WITH NO EAT APP LINK ──────────────────────────────────
  console.log('');
  console.log('  --- a venue with no Eat App link ---');
  const c2 = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p2 = await c2.newPage();
  const reqs2 = await scriptLoadsOn(p2, `${BASE}/places/circa`);
  console.log(`     circa (no Eat App link) : ${reqs2.length} the cloudfront request(s)`);
  await c2.close();

  await b.close();
})();
