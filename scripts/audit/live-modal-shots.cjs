/**
 * THE MODAL, OPEN, AT THE THREE WIDTHS.
 *
 * The screenshots the brief asks for: the event modal open on the
 * desktop, the iPad and the phone.
 *
 * USAGE
 * -----
 *   node scripts/audit/live-modal-shots.cjs --url=http://localhost:3121
 */

const path = require('path');
const fs = require('fs');
const { chromium, webkit, devices } = require(
  path.join(process.cwd(), 'node_modules/playwright-core')
);

const args = process.argv.slice(2);
const URL_UNDER_TEST =
  args.find((a) => a.startsWith('--url='))?.slice(6) || 'http://localhost:3121';
const OUT =
  args.find((a) => a.startsWith('--out='))?.slice(6) ||
  path.join(process.env.HOME, '.hermes/max/screenshots/2026-12-10/live-modal');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  console.log('');
  console.log(`  THE MODAL, OPEN — ${URL_UNDER_TEST}`);
  console.log(`  the screenshots: ${OUT}`);

  /* the desktop */
  {
    const browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto(URL_UNDER_TEST, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('[data-testid="live-events-section"]', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2500);
    await page.evaluate(() => {
      const sec = document.querySelector('[data-testid="live-events-section"]');
      const c = sec.querySelector('[data-testid="live-event-card"]');
      c.scrollIntoView({ block: 'center' });
      c.click();
    });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/modal-open-desktop-1440.png` });
    const has = await page.evaluate(() => !!document.querySelector('[data-testid="event-modal"]'));
    console.log(`  the desktop 1440: the modal is open: ${has}`);
    await browser.close();
  }

  /* the tablet and the phone */
  const browser = await webkit.launch();
  for (const [label, dev] of [['ipad-834', 'iPad Pro 11'], ['phone-390', 'iPhone 15']]) {
    const context = await browser.newContext({ ...devices[dev] });
    const page = await context.newPage();
    await page.goto(URL_UNDER_TEST, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('[data-testid="live-events-section"]', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2500);
    await page.evaluate(() => {
      const sec = document.querySelector('[data-testid="live-events-section"]');
      const c = sec.querySelector('[data-testid="live-event-card"]');
      c.scrollIntoView({ block: 'center' });
      c.click();
    });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/modal-open-${label}.png` });
    const has = await page.evaluate(() => !!document.querySelector('[data-testid="event-modal"]'));
    console.log(`  the ${label}: the modal is open: ${has}`);
    await context.close();
  }
  await browser.close();

  console.log('');
})().catch((e) => {
  console.error('  THE PROBE FAILED:', e);
  process.exit(2);
});
