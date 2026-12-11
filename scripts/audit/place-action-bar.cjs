/**
 * THE PLACE PAGE'S ACTION BAR.
 *
 * THE SCREENSHOT THE BRIEF ASKS FOR:
 * https://www.bahrainnights.com/places/bh-nights - showing the
 * "Book Table" and "Menu" buttons in the action bar.
 *
 * It also REPORTS whether those buttons are present, which is the
 * honest answer for today: the change request was already consumed
 * before the fix, so the two values are still null in the database
 * and the buttons are correctly hidden. The component renders them
 * when the props are truthy, and hides them when they are not.
 *
 * USAGE
 * -----
 *   node scripts/audit/place-action-bar.cjs --url=https://www.bahrainnights.com
 */

const path = require('path');
const fs = require('fs');
const { chromium } = require(path.join(process.cwd(), 'node_modules/playwright-core'));

const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('--url='))?.slice(6) || 'https://www.bahrainnights.com';
const PAGE = `${BASE}/places/bh-nights`;
const OUT =
  args.find((a) => a.startsWith('--out='))?.slice(6) ||
  path.join(process.env.HOME, '.hermes/max/screenshots/2026-12-11/venue-action-bar');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(4000);

  const state = await page.evaluate(() => {
    const text = document.body.innerText || '';
    const buttons = [...document.querySelectorAll('a, button')].map((b) => ({
      theText: (b.textContent || '').trim(),
      theHref: b.getAttribute('href') || '',
    }));
    return {
      theHasBookTable: buttons.some((b) => /book\s*table/i.test(b.theText)),
      theHasMenu: buttons.some((b) => /^menu$/i.test(b.theText)),
      theBookTableLinks: buttons.filter((b) => /book\s*table/i.test(b.theText)),
      theMenuLinks: buttons.filter((b) => /^menu$/i.test(b.theText)),
      theVenueName: document.querySelector('h1')?.textContent?.trim() || '',
      theHasAnyBookingWord: /book/i.test(text),
    };
  });

  console.log('');
  console.log('='.repeat(78));
  console.log(`  THE PLACE PAGE'S ACTION BAR — ${PAGE}`);
  console.log('='.repeat(78));
  console.log(`  the venue: ${state.theVenueName}`);
  console.log(`  the "Book Table" button: ${state.theHasBookTable ? 'PRESENT' : 'ABSENT'}`);
  state.theBookTableLinks.forEach((b) => console.log(`     ${b.theText} -> ${b.theHref}`));
  console.log(`  the "Menu" button       : ${state.theHasMenu ? 'PRESENT' : 'ABSENT'}`);
  state.theMenuLinks.forEach((b) => console.log(`     ${b.theText} -> ${b.theHref}`));

  await page.screenshot({ path: `${OUT}/places-bh-nights-1440.png`, fullPage: false });
  console.log(`  the screenshot: ${OUT}/places-bh-nights-1440.png`);

  /* and the action bar area, cropped */
  const bar = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('a, button')].filter((b) =>
      /book\s*table|^menu$/i.test((b.textContent || '').trim())
    );
    if (btns.length) {
      const r = btns[0].getBoundingClientRect();
      return { x: Math.max(0, r.left - 220), y: Math.max(0, r.top - 40), width: 700, height: 150 };
    }
    return null;
  });
  if (bar) {
    await page.screenshot({ path: `${OUT}/places-bh-nights-action-bar.png`, clip: bar });
    console.log(`  the action bar crop: ${OUT}/places-bh-nights-action-bar.png`);
  } else {
    console.log('  the action bar crop: not taken - neither button is on the page');
  }

  console.log('');
  await browser.close();
})().catch((e) => {
  console.error('  THE PROBE FAILED:', e);
  process.exit(2);
});
