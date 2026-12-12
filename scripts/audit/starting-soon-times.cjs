/**
 * THE STARTING SOON CARD - ONE TIME RANGE PER CARD.
 *
 * The badge used to carry the start time, and the row below carried
 * the END time on its own with an identical clock icon and no label.
 * A card reading "16:00 ... 20:00" looks like two conflicting start
 * times.
 *
 * This checks:
 *   1. Each card's badge holds ONE time range.
 *   2. The bottom row has no second clock time.
 *   3. A card with no end time shows just the start.
 */
const { chromium } = require('/Users/cheypunova/repos/BahrainNights/node_modules/playwright-core');

const BASE = process.argv[2] || 'http://localhost:3181';
const OUT = process.env.HOME + '/.hermes/max/screenshots/2026-12-12';

const fs = require('fs');
fs.mkdirSync(OUT, { recursive: true });

async function readCards(page) {
  return await page.evaluate(() => {
    // the live/starting-soon section
    // the SMALLEST element that holds the heading and the cards
    const headings = [...document.querySelectorAll('h2, h3')].filter((x) =>
      /Starting Soon|Happening Now/i.test(x.textContent || '')
    );
    if (!headings.length) return { theFound: false };
    const heading = headings[0];
    let section = heading.parentElement;
    while (section && section.querySelectorAll('a[href^="/events/"]').length === 0) {
      section = section.parentElement;
    }
    if (!section) return { theFound: false };

    // the cards are the anchors to an event
    const cards = [...section.querySelectorAll('a[href^="/events/"]')];
    const out = [];
    for (const card of cards) {
      // the badge: the small pill with a clock
      const badge = [...card.querySelectorAll('div')].find((d) => {
        const c = d.className || '';
        return typeof c === 'string' && c.includes('rounded-full') && c.includes('text-xs');
      });
      const badgeText = badge ? (badge.textContent || '').trim() : null;

      // every clock icon in the card
      const clocks = [...card.querySelectorAll('svg')].filter(
        (s) => (s.className.baseVal || '').includes('lucide-clock')
      );

      // the bottom row text
      const row = card.querySelector('div.flex.items-center.gap-4');
      const rowText = row ? (row.textContent || '').trim() : null;

      out.push({
        theTitle: (card.querySelector('h3')?.textContent || '').trim().slice(0, 46),
        theBadge: badgeText,
        theClocks: clocks.length,
        theRowText: rowText,
      });
    }
    return { theFound: true, theCards: out };
  });
}

(async () => {
  const b = await chromium.launch();

  for (const [label, w, h] of [['desktop-1440', 1440, 900], ['phone-390', 390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    const p = await c.newPage();
    await p.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await p.waitForTimeout(6000);

    const r = await readCards(p);
    console.log(`  --- the cards, ${label} ---`);
    if (!r.theFound) {
      console.log('     the section was not found');
    } else {
      console.log(`     the cards: ${r.theCards.length}`);
      r.theCards.forEach((card) => {
        const theRange = /^\d{1,2}:\d{2}\s*–\s*\d{1,2}:\d{2}$/.test(card.theBadge || '');
        const theStartOnly = /^\d{1,2}:\d{2}$/.test(card.theBadge || '');
        const theOneTime = theRange || theStartOnly;
        console.log(`     the badge: ${JSON.stringify(card.theBadge)}  the clocks: ${card.theClocks}  the row: ${JSON.stringify(card.theRowText)}`);
        console.log(`        the title: ${card.theTitle}`);
        console.log(`        -> ONE TIME, IN THE BADGE: ${theOneTime && card.theClocks === 1}`);
      });
    }
    await p.screenshot({ path: `${OUT}/starting-soon-${label}.png`, fullPage: false });
    await c.close();
  }

  await b.close();
})();
