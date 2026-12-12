/**
 * THE STARTING SOON SECTION - SCREENSHOTS.
 *
 * Desktop and 390px, of the "Starting Soon" section specifically, so
 * the card can be read: one time range in the badge, the venue and
 * the flag below, and one clock icon.
 */
const { chromium } = require('/Users/cheypunova/repos/BahrainNights/node_modules/playwright-core');

const BASE = process.argv[2] || 'http://localhost:3181';
const OUT = process.env.HOME + '/.hermes/max/screenshots/2026-12-12';
const fs = require('fs');
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const b = await chromium.launch();

  for (const [label, w, h] of [['desktop-1440', 1440, 900], ['phone-390', 390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    const p = await c.newPage();
    await p.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await p.waitForTimeout(6000);

    /* find the Starting Soon block */
    const box = await p.evaluate(({ theW, theH }) => {
      const all = [...document.querySelectorAll('section, div')];
      const section = all.find((s) => /Starting Soon|Happening Now/i.test(s.textContent || ''));
      if (!section) return null;
      // the heading's parent, which holds the cards
      const heading = [...section.querySelectorAll('h2, h3')].find((x) =>
        /Starting Soon|Happening Now/i.test(x.textContent || '')
      );
      /*
       * The holder is the ancestor that holds BOTH the heading and the
       * event cards - so the screenshot shows the heading and the
       * cards together, which is the thing being changed.
       */
      let holder = heading;
      while (
        holder &&
        holder.querySelectorAll('a[href^="/events/"]').length === 0
      ) {
        holder = holder.parentElement;
      }
      if (!holder) holder = section;
      holder.scrollIntoView({ block: 'center' });
      const r = holder.getBoundingClientRect();
      return {
        x: Math.max(0, Math.round(r.x) - 12),
        y: Math.max(0, Math.round(r.y) - 12),
        width: Math.min(theW, Math.round(r.width) + 24),
        height: Math.min(theH, Math.round(r.height) + 24),
      };
    }, { theW: w, theH: h });

    if (!box) {
      console.log(`  ${label}: the section was not found`);
    } else {
      await p.waitForTimeout(600);
      const shot = await p.screenshot({ clip: box });
      fs.writeFileSync(`${OUT}/starting-soon-${label}.png`, shot);
      console.log(`  ${label}: the screenshot is saved  ${JSON.stringify(box)}`);
    }
    await c.close();
  }

  await b.close();
})();
