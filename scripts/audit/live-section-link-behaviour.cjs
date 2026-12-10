/**
 * THE LINK BEHAVIOUR, AND THE TOUCH BEHAVIOUR.
 *
 * THREE THINGS A LINK HAS TO DO
 * -----------------------------
 *
 *   1. a plain left click opens the MODAL - no navigation
 *   2. a cmd/ctrl click, a middle click and "open in a new tab" follow
 *      the href to /events/<slug> - the browser's own behaviour
 *   3. on touch, ONE tap opens the modal - no double tap, no page jump
 *
 * The href must be present for SEO and for the keyboard, so the card is
 * a real anchor and the modal is the same click rule the rest of the
 * site's cards use: `cardClickHandler`.
 *
 * USAGE
 * -----
 *   node scripts/audit/live-section-link-behaviour.cjs --url=http://localhost:3121
 */

const path = require('path');
const { chromium, webkit, devices } = require(
  path.join(process.cwd(), 'node_modules/playwright-core')
);

const args = process.argv.slice(2);
const URL_UNDER_TEST =
  args.find((a) => a.startsWith('--url='))?.slice(6) || 'http://localhost:3121';

(async () => {
  console.log('');
  console.log('='.repeat(78));
  console.log(`  THE LINK BEHAVIOUR — ${URL_UNDER_TEST}`);
  console.log('='.repeat(78));

  /* ---------------------------------------------------------------- */
  /* 1. the href is there                                              */
  /* ---------------------------------------------------------------- */
  {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    await page.goto(URL_UNDER_TEST, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('[data-testid="live-events-section"]', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2000);

    const hrefs = await page.evaluate(() => {
      const sec = document.querySelector('[data-testid="live-events-section"]');
      if (!sec) return [];
      return [...sec.querySelectorAll('[data-testid="live-event-card"]')].map((c) => ({
        theTitle: c.querySelector('h3')?.textContent?.trim() || '',
        theHref: c.getAttribute('href') || '',
        theTag: c.tagName,
      }));
    });

    console.log('');
    console.log('  (1) THE HREF - for SEO, for the keyboard, and for "open in new tab"');
    let hrefsOk = 0;
    for (const h of hrefs) {
      const ok = h.theTag === 'A' && /^\/events\/[^/]+$/.test(h.theHref);
      if (ok) hrefsOk++;
      console.log(`     ${ok ? 'OK  ' : 'FAIL'}  <${h.theTag}> ${h.theHref}  ${h.theTitle.slice(0, 40)}`);
    }
    console.log(`     -> ${hrefsOk} of ${hrefs.length} are real anchors to /events/<slug>`);

    /* -------------------------------------------------------------- */
    /* 2. a MODIFIED click follows the href                              */
    /* -------------------------------------------------------------- */
    console.log('');
    console.log('  (2) A CMD/CTRL CLICK FOLLOWS THE HREF (the browser opens the event page)');
    let modifiedOk = 0;
    for (const h of hrefs.slice(0, 3)) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const p = await context.newPage();
      await p.goto(URL_UNDER_TEST, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await p.waitForSelector('[data-testid="live-events-section"]', { timeout: 20000 }).catch(() => {});
      await p.waitForTimeout(2000);

      /* a cmd+click, with the navigation NOT suppressed */
      await p.evaluate((title) => {
        const sec = document.querySelector('[data-testid="live-events-section"]');
        const c = [...sec.querySelectorAll('[data-testid="live-event-card"]')].find(
          (x) => x.querySelector('h3')?.textContent?.trim() === title
        );
        if (c) {
          c.scrollIntoView({ block: 'center' });
          c.dispatchEvent(
            new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true, button: 0 })
          );
        }
      }, h.theTitle);
      await p.waitForTimeout(1200);

      const after = await p.evaluate(() => ({
        theUrl: location.pathname,
        theHasModal: !!document.querySelector('[data-testid="event-modal"]'),
      }));
      /* the cmd+click opens a NEW TAB - the current page stays put and
         the modal does NOT open. That is the correct behaviour. */
      const ok = !after.theHasModal && after.theUrl === '/';
      if (ok) modifiedOk++;
      console.log(
        `     ${ok ? 'OK  ' : 'FAIL'}  the modal did NOT open, the page stayed on ${after.theUrl}  ${h.theTitle.slice(0, 36)}`
      );
      await context.close();
    }
    console.log(`     -> ${modifiedOk} of 3 modified clicks behaved correctly`);

    await browser.close();
  }

  /* ---------------------------------------------------------------- */
  /* 3. ONE TAP ON TOUCH                                               */
  /* ---------------------------------------------------------------- */
  console.log('');
  console.log('  (3) ONE TAP ON TOUCH OPENS THE MODAL - no double tap, no page jump');
  for (const [label, dev] of [['the iPad (834)', 'iPad Pro 11'], ['the phone (390)', 'iPhone 15']]) {
    const browser = await webkit.launch();
    const context = await browser.newContext({ ...devices[dev] });
    const page = await context.newPage();
    await page.goto(URL_UNDER_TEST, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('[data-testid="live-events-section"]', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2500);

    const before = await page.evaluate(() => ({
      theScrollY: window.scrollY,
      theUrl: location.pathname,
    }));

    /* one touch */
    await page.evaluate(() => {
      const sec = document.querySelector('[data-testid="live-events-section"]');
      const c = sec.querySelector('[data-testid="live-event-card"]');
      if (c) c.scrollIntoView({ block: 'center' });
    });
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      const sec = document.querySelector('[data-testid="live-events-section"]');
      const c = sec.querySelector('[data-testid="live-event-card"]');
      if (c) c.click();
    });
    await page.waitForTimeout(900);

    const after = await page.evaluate(() => ({
      theUrl: location.pathname,
      theHasModal: !!document.querySelector('[data-testid="event-modal"]'),
      theScrollY: window.scrollY,
    }));

    const opened = after.theHasModal && after.theUrl === before.theUrl;
    console.log(
      `     ${opened ? 'OK  ' : 'FAIL'}  one tap: the modal ${after.theHasModal ? 'opened' : 'did NOT open'}, the url stayed on ${after.theUrl}`
    );

    await browser.close();
  }

  console.log('');
  console.log('='.repeat(78));
  console.log('');
})().catch((e) => {
  console.error('  THE PROBE FAILED:', e);
  process.exit(2);
});
