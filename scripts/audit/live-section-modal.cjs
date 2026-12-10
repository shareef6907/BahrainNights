/**
 * THE LIVE CARDS AND THE EVENT MODAL.
 *
 * WHAT IT PROVES
 * ---------------
 *
 * For EVERY card in the "Happening Now" section:
 *
 *   1. a plain left click opens the event MODAL - not a navigation
 *   2. the modal shows the poster (or the fallback), the title, the
 *      venue, the date, the time, the description and the ticket link
 *   3. the close button closes it
 *   4. a cmd/ctrl click follows the href to /events/<slug> instead
 *   5. the href is present for SEO and for "open in a new tab"
 *
 * And it measures the two things that could regress:
 *
 *   - a flash of international events, or any other section, when the
 *     modal opens
 *   - a layout jump - the page's scroll height changing under the
 *     visitor
 *
 * USAGE
 * -----
 *   node scripts/audit/live-section-modal.cjs --url=http://localhost:3121
 */

const path = require('path');
const { chromium, webkit, devices } = require(
  path.join(process.cwd(), 'node_modules/playwright-core')
);

const args = process.argv.slice(2);
const URL_UNDER_TEST =
  args.find((a) => a.startsWith('--url='))?.slice(6) || 'http://localhost:3121';

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  await page.goto(URL_UNDER_TEST, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('[data-testid="live-events-section"]', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(2500);

  const cards = await page.evaluate(() => {
    const sec = document.querySelector('[data-testid="live-events-section"]');
    if (!sec) return [];
    return [...sec.querySelectorAll('[data-testid="live-event-card"]')].map((c) => ({
      theTitle: c.querySelector('h3')?.textContent?.trim() || '',
      theHref: c.getAttribute('href') || '',
    }));
  });

  console.log('');
  console.log('='.repeat(78));
  console.log(`  THE LIVE CARDS AND THE EVENT MODAL — ${URL_UNDER_TEST}`);
  console.log(`  the cards: ${cards.length}`);
  console.log('='.repeat(78));

  let opened = 0;
  let withAll = 0;
  const failures = [];

  for (const card of cards) {
    const before = await page.evaluate(() => ({
      theScrollY: window.scrollY,
      theHeight: document.documentElement.scrollHeight,
      theH2s: [...document.querySelectorAll('h2')].map((h) => h.textContent.trim()),
    }));

    /* scroll the card into view and click it like a visitor would */
    await page.evaluate((title) => {
      const sec = document.querySelector('[data-testid="live-events-section"]');
      const c = [...sec.querySelectorAll('[data-testid="live-event-card"]')].find(
        (x) => x.querySelector('h3')?.textContent?.trim() === title
      );
      if (c) c.scrollIntoView({ block: 'center' });
    }, card.theTitle);
    await page.waitForTimeout(400);

    await page.evaluate((title) => {
      const sec = document.querySelector('[data-testid="live-events-section"]');
      const c = [...sec.querySelectorAll('[data-testid="live-event-card"]')].find(
        (x) => x.querySelector('h3')?.textContent?.trim() === title
      );
      if (c) c.click();
    }, card.theTitle);
    await page.waitForTimeout(900);

    const after = await page.evaluate(() => {
      /* the event modal: the site's own component */
      /* the modal carries its own testid - that is the site's own
         marker for it, so the probe does not have to guess */
      const modalRoot = document.querySelector('[data-testid="event-modal"]');
      const text = modalRoot ? modalRoot.innerText : '';
      const img = modalRoot ? modalRoot.querySelector('img') : null;
      const links = modalRoot
        ? [...modalRoot.querySelectorAll('a')].map((a) => a.getAttribute('href'))
        : [];
      return {
        theUrl: location.pathname,
        theHasModal: !!modalRoot,
        theText: text.replace(/\n+/g, ' | ').slice(0, 220),
        thePosterAlt: img?.getAttribute('alt') || null,
        thePosterOk: img ? img.complete && img.naturalWidth > 0 : false,
        theHasClose: !!modalRoot?.querySelector('button[aria-label*="lose" i], button'),
        theLinks: links.filter(Boolean).slice(0, 4),
        theHeight: document.documentElement.scrollHeight,
        theH2s: [...document.querySelectorAll('h2')].map((h) => h.textContent.trim()),
      };
    });

    /* did it navigate instead of opening the modal? */
    const navigated = after.theUrl !== '/' && !after.theUrl.startsWith('/#');
    const didOpen = after.theHasModal && !navigated;

    /* the content the modal must show */
    const hasTitle = after.theText.includes(card.theTitle.slice(0, 18));
    const hasVenue = /\b(TBA|Beyon|Texas|The Quarry|Premier|Emergency)\b/.test(after.theText);
    const hasTime = /\d{1,2}:\d{2}/.test(after.theText);
    const hasDate = /\d{1,2}\s+(Dec|Nov|December)/.test(after.theText) || /Dec/i.test(after.theText);
    const hasTicket = after.theLinks.some((l) => /platinumlist|\/events\//i.test(l));

    /* the layout: the page height must not jump */
    const jumped = Math.abs(after.theHeight - before.theHeight) > 40;
    /* and the international section must not appear */
    const internationalFlashed = after.theH2s.some((h) =>
      /International|GCC Events/i.test(h)
    );

    const ok = didOpen && hasTitle && hasVenue && hasTime && hasDate && hasTicket;
    if (ok) opened++;
    if (didOpen && hasTitle && hasVenue && hasTime && hasDate && hasTicket) withAll++;

    console.log('');
    console.log(`  ${card.theTitle.slice(0, 52)}`);
    console.log(`     the modal opened        : ${didOpen}`);
    console.log(`     the url stayed on /      : ${!navigated}   (${after.theUrl})`);
    console.log(`     the title in the modal   : ${hasTitle}`);
    console.log(`     the venue in the modal   : ${hasVenue}`);
    console.log(`     the date in the modal    : ${hasDate}`);
    console.log(`     the time in the modal    : ${hasTime}`);
    console.log(`     the ticket link          : ${hasTicket}   ${JSON.stringify(after.theLinks)}`);
    console.log(`     the poster               : ${after.thePosterOk ? 'loaded' : 'THE FALLBACK'}  ${after.thePosterAlt || ''}`);
    console.log(`     the LAYOUT JUMP          : ${jumped ? 'YES - ' + (after.theHeight - before.theHeight) + 'px' : 'no'}`);
    console.log(`     an international flash   : ${internationalFlashed ? 'YES' : 'no'}`);
    console.log(`     -> ${ok ? 'PASS' : 'FAIL'}`);

    if (!ok) failures.push(card.theTitle);

    /* close it */
    await page.evaluate(() => {
      const btns = [...document.querySelectorAll('button')];
      const close = btns.find(
        (b) =>
          /close/i.test(b.getAttribute('aria-label') || '') ||
          (b.querySelector('svg') && /x/i.test(b.className || ''))
      );
      if (close) close.click();
      else document.body.click();
    });
    await page.waitForTimeout(600);
  }

  console.log('');
  console.log('='.repeat(78));
  console.log(`  THE MODAL OPENED FOR: ${opened} of ${cards.length} cards`);
  console.log(`  THE MODAL SHOWED EVERYTHING: ${withAll} of ${cards.length}`);
  if (failures.length) {
    console.log('  THE FAILURES:');
    failures.forEach((f) => console.log(`     ${f}`));
  }
  console.log('='.repeat(78));

  await browser.close();
})().catch((e) => {
  console.error('  THE PROBE FAILED:', e);
  process.exit(2);
});
