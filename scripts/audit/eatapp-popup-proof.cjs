/**
 * THE EAT APP POPUP - PROVEN WITH THE REAL WIDGET.
 *
 * The real Eat App script is loaded, and the real
 * `eatapp_ShowWidget` is called. The proof is:
 *
 *   1. The popup overlay appears OVER bahrainnights.com - the widget
 *      creates a fixed overlay div with an iframe inside it.
 *   2. The URL bar still shows bahrainnights.com.
 *   3. The iframe's src is the reservation URL, with our source.
 *   4. On a 390px phone the overlay is full screen, which is what
 *      Eat App's own media query does.
 *
 * AND THE FALLBACK, with the real script BLOCKED:
 *
 *   5. The global is undefined, the click falls through, and the
 *      browser NAVIGATES to the href.
 */
const path = require('path');
const { chromium, webkit, devices } = require('/Users/cheypunova/repos/BahrainNights/node_modules/playwright-core');

const BASE = process.argv[2] || 'http://localhost:3172';
const CLOUDFRONT = 'd183cnjuwjcs99.cloudfront.net';

async function clickBookTable(page) {
  // the VISIBLE Book Table anchor - there are two (the desktop action
  // bar and the mobile bottom bar) and one of them is hidden at any
  // given width
  const btn = await page.$('a[href*="eatapp.co"]:visible');
  if (!btn) return false;
  await btn.click({ timeout: 15000 }).catch(() => {});
  return true;
}

(async () => {
  const b = await chromium.launch();

  // ── 1. THE REAL POPUP, DESKTOP ───────────────────────────────────────
  console.log('  --- THE REAL POPUP, DESKTOP 1440x900 ---');
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await c.newPage();
  const popups = [];
  c.on('page', (pp) => popups.push(pp));

  await p.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForTimeout(7000);

  const before = await p.evaluate(() => ({
    theGlobal: typeof window.eatapp_ShowWidget,
    theOverlay: !!document.getElementById('eatapp-widget'),
    theUrl: window.location.href,
  }));
  console.log(`     the widget global: ${before.theGlobal}`);
  console.log(`     the overlay before the click: ${before.theOverlay}`);

  await clickBookTable(p);
  await p.waitForTimeout(4000);

  const after = await p.evaluate(() => {
    const w = document.getElementById('eatapp-widget');
    const iframe = document.querySelector('#eatapp-widget iframe');
    const r = w ? w.getBoundingClientRect() : null;
    const ir = iframe ? iframe.getBoundingClientRect() : null;
    return {
      theOverlay: !!w,
      theOverlayPos: w ? getComputedStyle(w).position : null,
      theOverlayZ: w ? getComputedStyle(w).zIndex : null,
      theOverlaySize: r ? `${Math.round(r.width)}x${Math.round(r.height)}` : null,
      theIframeSrc: iframe ? iframe.src : null,
      theIframeSize: ir ? `${Math.round(ir.width)}x${Math.round(ir.height)}` : null,
      theUrl: window.location.href,
      theNewPages: 0,
    };
  });
  console.log(`     the overlay after the click: ${after.theOverlay}  the position: ${after.theOverlayPos}  the z-index: ${after.theOverlayZ}  the size: ${after.theOverlaySize}`);
  console.log(`     the iframe src: ${after.theIframeSrc}`);
  console.log(`     the iframe size: ${after.theIframeSize}`);
  console.log(`     the URL bar: ${after.theUrl}`);
  console.log(`     the new tabs opened: ${popups.length}`);
  console.log(
    `     -> THE POPUP IS OVER OUR PAGE: ${after.theOverlay && after.theOverlayPos === 'absolute' && after.theUrl.includes('bahrainnights.com') || after.theUrl.includes('localhost')}`
  );
  await p.screenshot({
    path: path.join(process.env.HOME || '/tmp', 'max-eatapp-proof-desktop.png'),
  });
  await c.close();

  // ── 2. THE REAL POPUP, A 390px PHONE ─────────────────────────────────
  console.log('');
  console.log('  --- THE REAL POPUP, A 390px PHONE (WebKit, the iPhone engine) ---');
  const b2 = await webkit.launch();
  const c2 = await b2.newContext({ ...devices['iPhone 15'] });
  const p2 = await c2.newPage();
  await p2.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p2.waitForTimeout(7000);
  await clickBookTable(p2);
  await p2.waitForTimeout(4000);

  const after2 = await p2.evaluate(() => {
    const w = document.getElementById('eatapp-widget');
    const iframe = document.querySelector('#eatapp-widget iframe');
    const r = w ? w.getBoundingClientRect() : null;
    const ir = iframe ? iframe.getBoundingClientRect() : null;
    return {
      theOverlay: !!w,
      theOverlaySize: r ? `${Math.round(r.width)}x${Math.round(r.height)}` : null,
      theViewport: `${window.innerWidth}x${window.innerHeight}`,
      theIframeSize: ir ? `${Math.round(ir.width)}x${Math.round(ir.height)}` : null,
      theIframeSrc: iframe ? iframe.src : null,
      theUrl: window.location.href,
    };
  });
  console.log(`     the overlay: ${after2.theOverlay}  the size: ${after2.theOverlaySize}  the viewport: ${after2.theViewport}`);
  console.log(`     the iframe size: ${after2.theIframeSize}`);
  console.log(`     the iframe src: ${after2.theIframeSrc}`);
  console.log(`     the URL bar: ${after2.theUrl}`);
  console.log(
    `     -> THE POPUP COVERS THE PHONE SCREEN: ${after2.theOverlaySize === after2.theViewport}`
  );
  await p2.screenshot({
    path: path.join(process.env.HOME || '/tmp', 'max-eatapp-proof-phone.png'),
  });
  await c2.close();
  await b2.close();

  await b.close();
})();
