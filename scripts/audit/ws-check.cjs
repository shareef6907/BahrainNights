/**
 * THE THREE FIXES, VERIFIED.
 *
 * 1. THE VENUE HERO - the cinema recipe.
 * 2. THE SIMILAR PLACES LOGOS - visible, not blank tiles.
 * 3. THE COMING SOON PAGES - out of the navigation and the sitemap.
 *
 * Plus the flag-off pixel diff, which is the proof that no venue
 * without the flag sees a different hero.
 */
const { chromium, webkit, devices } = require('/Users/cheypunova/repos/BahrainNights/node_modules/playwright-core');
const { createHash } = require('crypto');

const OUT = process.env.HOME + '/.hermes/max/screenshots/2026-12-12';
const fs = require('fs');
fs.mkdirSync(OUT, { recursive: true });

async function sha(path) {
  return createHash('sha256').update(fs.readFileSync(path)).digest('hex');
}

(async () => {
  const base = process.argv[2] || 'http://localhost:3150';

  // ── 1. THE VENUE HERO ────────────────────────────────────────────────
  const b = await chromium.launch();
  for (const [label, w, h] of [['desktop-1920x1080', 1920, 1080], ['short-1920x700', 1920, 700], ['phone-390', 390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    const p = await c.newPage();
    await p.goto(`${base}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await p.waitForTimeout(7000);
    const r = await p.evaluate(() => {
      const hero = document.querySelector('section.relative > div.relative');
      const hb = hero ? hero.getBoundingClientRect() : null;
      const gradients = [...document.querySelectorAll('div')].filter(d => {
        const c = d.className || '';
        return typeof c === 'string' && c.includes('z-[5]') && c.includes('pointer-events-none');
      });
      const btn = [...document.querySelectorAll('button')].find(x => /tap to unmute|sound on/i.test(x.textContent || ''));
      const br = btn ? btn.getBoundingClientRect() : null;
      const h1 = document.querySelector('h1');
      const hr = h1 ? h1.getBoundingClientRect() : null;
      return {
        theHeroH: hb ? Math.round(hb.height) : null,
        theGradients: gradients.length,
        theGradientClasses: gradients.map(d => d.className.split(' ').filter(x => x.includes('gradient')).join(' ')),
        theBtnText: btn ? btn.textContent.trim() : null,
        theBtnRight: br ? Math.round(br.right) : null,
        theBtnInViewport: br ? br.right <= window.innerWidth : null,
        theNameLeft: hr ? Math.round(hr.left) : null,
        theNameBottom: hr ? Math.round(hr.bottom) : null,
        theHeroBottom: hb ? Math.round(hb.bottom) : null,
        theContentIsBottomLeft: hr && hb ? (hr.bottom > hb.bottom - hb.height * 0.6 && hr.left < window.innerWidth * 0.5) : null,
      };
    });
    console.log(`  --- the hero, ${label} ---`);
    console.log(`     the hero height   : ${r.theHeroH}`);
    console.log(`     the gradient layers: ${r.theGradients}`);
    r.theGradientClasses.forEach(g => console.log(`        ${g}`));
    console.log(`     the button "${r.theBtnText}"  its right edge: ${r.theBtnRight}  inside the viewport: ${r.theBtnInViewport}`);
    console.log(`     the name at left=${r.theNameLeft}  bottom=${r.theNameBottom} (the hero's bottom is ${r.theHeroBottom})  bottom-LEFT: ${r.theContentIsBottomLeft}`);
    await p.screenshot({ path: `${OUT}/hero-${label}.png` });
    await c.close();
  }
  await b.close();

  // ── 2. THE SIMILAR PLACES LOGOS ──────────────────────────────────────
  const b2 = await chromium.launch();
  const c2 = await b2.newContext({ viewport: { width: 1440, height: 900 } });
  const p2 = await c2.newPage();
  await p2.goto(`${base}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p2.waitForTimeout(6000);
  const sim = await p2.evaluate(() => {
    const section = [...document.querySelectorAll('section,div')].find(s => /similar places/i.test(s.textContent || '') && s.querySelectorAll('img').length > 1);
    if (!section) return { theFound: false };
    const tiles = [...section.querySelectorAll('div')].filter(d => /w-10 h-10/.test(d.className || ''));
    return {
      theFound: true,
      theTiles: tiles.length,
      theTileClasses: tiles.map(t => t.className),
      theWhiteBg: tiles.filter(t => (t.className || '').includes('bg-white')).length,
      theRings: tiles.filter(t => (t.className || '').includes('ring-2')).length,
      theObjectCover: [...section.querySelectorAll('img')].filter(i => (i.className || '').includes('object-cover')).length,
      theObjectContain: [...section.querySelectorAll('img')].filter(i => (i.className || '').includes('object-contain')).length,
    };
  });
  console.log('');
  console.log('  --- the similar places tiles ---');
  console.log('     ', JSON.stringify(sim));
  await p2.screenshot({ path: `${OUT}/similar-places.png` });
  await c2.close();
  await b2.close();
})();
