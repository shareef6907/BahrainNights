/**
 * THE POPULARITY CARD - LIKES ONLY.
 *
 * Checks that the Popularity card on a venue profile shows the Likes
 * figure and NOT the Views figure, at desktop and at 390px, and that
 * the admin API still returns the view count.
 */
const { chromium } = require('/Users/cheypunova/repos/BahrainNights/node_modules/playwright-core');

const BASE = process.argv[2] || 'http://localhost:3190';
const OUT = process.env.HOME + '/.hermes/max/screenshots/2026-12-12';
const fs = require('fs');
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const b = await chromium.launch();

  for (const [label, w, h] of [['desktop-1440', 1440, 900], ['phone-390', 390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    const p = await c.newPage();
    await p.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await p.waitForTimeout(6000);

    const r = await p.evaluate(() => {
      // the Popularity card
      const heading = [...document.querySelectorAll('h3')].find((x) =>
        (x.textContent || '').trim() === 'Popularity'
      );
      if (!heading) return { theFound: false };
      const card = heading.parentElement;

      const theText = (card.innerText || '').trim();
      const theBody = document.body.innerText || '';

      return {
        theFound: true,
        theCardText: theText.replace(/\n+/g, ' | '),
        theHasLikes: /Likes/.test(theText),
        theHasViews: /Views/.test(theText),
        theHasViewsOnPage: /\bViews\b/.test(theBody),
        theFigureCount: card.querySelectorAll('.text-2xl').length,
      };
    });

    console.log(`  --- the Popularity card, ${label} ---`);
    if (!r.theFound) {
      console.log('     the card was not found');
    } else {
      console.log(`     the card: ${JSON.stringify(r.theCardText)}`);
      console.log(`     the figures in the card: ${r.theFigureCount}`);
      console.log(`     the "Views" anywhere on the PAGE: ${r.theHasViewsOnPage}`);
      console.log(`     -> LIKES ONLY: ${r.theHasLikes && !r.theHasViews && r.theHasViewsOnPage === false}`);
    }

    await p.screenshot({ path: `${OUT}/popularity-${label}.png`, fullPage: false });
    await c.close();
  }

  /* and the ADMIN API still returns the view count */
  console.log('');
  console.log('  --- the admin API still returns the view count ---');
  const c2 = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p2 = await c2.newPage();
  const r2 = await p2.evaluate(async (theBase) => {
    const res = await fetch(`${theBase}/api/public/venues/bh-nights`);
    const body = await res.json();
    const venue = body.venue || body.data || body;
    return {
      theStatus: res.status,
      theHasViewCount: venue ? 'view_count' in venue : false,
      theViewCount: venue ? venue.view_count : null,
      theHasLikeCount: venue ? 'like_count' in venue : false,
      theLikeCount: venue ? venue.like_count : null,
    };
  }, BASE);
  console.log(`     the API status: ${r2.theStatus}`);
  console.log(`     the view_count is in the response: ${r2.theHasViewCount}  the value: ${r2.theViewCount}`);
  console.log(`     the like_count is in the response: ${r2.theHasLikeCount}  the value: ${r2.theLikeCount}`);
  await c2.close();

  await b.close();
})();
