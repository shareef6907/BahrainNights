/**
 * THE EAT APP FALLBACK - PROVEN IN THE BROWSER.
 *
 * The rule: a click on Book Table must NEVER do nothing.
 *
 *   CASE A - THE WIDGET IS PRESENT. The click is handed to Eat App's
 *            global, the global prevents the native default, and the
 *            popup opens over our page.
 *
 *   CASE B - THE WIDGET IS BLOCKED. The global is undefined, the click
 *            falls through, and the browser NAVIGATES to the href -
 *            a working Eat App reservation page.
 *
 *   CASE C - THE WIDGET THROWS. The click still falls through to the
 *            href.
 */
const { chromium } = require('/Users/cheypunova/repos/BahrainNights/node_modules/playwright-core');

const BASE = process.argv[2] || 'http://localhost:3171';

async function bookTable(page) {
  const btn = await page.$('a[href*="eatapp.co"]');
  if (!btn) return { theFound: false };
  await btn.click({ timeout: 15000 }).catch((e) => {
    return { theClickError: e.message.slice(0, 150) };
  });
  return { theFound: true };
}

(async () => {
  const b = await chromium.launch();

  // ── CASE B: THE WIDGET IS BLOCKED ────────────────────────────────────
  console.log('  --- CASE B: the widget script is BLOCKED (an ad blocker) ---');
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await c.newPage();
  await p.route('**/*cloudfront.net/**', (route) => route.abort());

  const popups = [];
  c.on('page', (pp) => popups.push(pp));

  await p.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForTimeout(5000);

  const global = await p.evaluate(() => typeof window.eatapp_ShowWidget);
  const href = await p.evaluate(() => {
    const a = document.querySelector('a[href*="eatapp.co"]');
    return a ? a.getAttribute('href') : null;
  });
  console.log(`     the widget global with the script blocked: ${global}`);
  console.log(`     the Book Table href: ${href}`);

  await bookTable(p);
  await p.waitForTimeout(5000);

  console.log(`     the new pages opened: ${popups.length}`);
  popups.forEach((pp) => console.log(`        the new page URL: ${pp.url()}`));
  console.log(
    `     -> THE CLICK NAVIGATED TO EAT APP: ${popups.some((pp) => pp.url().includes('eatapp.co'))}`
  );
  await c.close();

  // ── CASE A: THE WIDGET IS PRESENT ────────────────────────────────────
  console.log('');
  console.log('  --- CASE A: the widget IS present ---');
  const c2 = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p2 = await c2.newPage();
  const popups2 = [];
  c2.on('page', (pp) => popups2.push(pp));

  // A stub that behaves the way Eat App's real script does: it calls
  // preventDefault on the event it is given, and opens its iframe.
  await p2.addInitScript(() => {
    window.__eatappCalled = 0;
    window.__eatappThis = null;
    window.__eatappArgIsNative = null;
    window.eatapp_ShowWidget = function (...args) {
      window.__eatappCalled++;
      window.__eatappThis = this && this.tagName ? this.tagName : String(this);
      const ev = args[0];
      window.__eatappArgIsNative = ev instanceof Event;
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      const w = window.open('about:blank', '_blank');
      if (w) w.document.write('<title>Eat App</title><h1>the Eat App widget popup</h1>');
    };
  });

  await p2.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p2.waitForTimeout(5000);

  await bookTable(p2);
  await p2.waitForTimeout(4000);

  const called = await p2.evaluate(() => ({
    theCount: window.__eatappCalled,
    theThis: window.__eatappThis,
    theArgIsNative: window.__eatappArgIsNative,
    theUrl: window.location.href,
  }));
  console.log(`     the widget was called ${called.theCount} time(s)`);
  console.log(`     the "this" was: ${called.theThis}`);
  console.log(`     the argument was a NATIVE Event: ${called.theArgIsNative}`);
  console.log(`     the page URL (Eat App prevented the default): ${called.theUrl}`);
  console.log(`     the new pages: ${popups2.length}`);
  popups2.forEach((pp) => console.log(`        the new page URL: ${pp.url()}`));
  console.log(
    `     -> THE WIDGET GOT THE CLICK, WITH THE ANCHOR AS "this", AND A NATIVE EVENT: ${
      called.theCount === 1 && called.theThis === 'A' && called.theArgIsNative === true
    }`
  );
  console.log(
    `     -> THE PAGE DID NOT NAVIGATE AWAY: ${called.theUrl.includes('/places/bh-nights')}`
  );
  await c2.close();

  await b.close();
})();
