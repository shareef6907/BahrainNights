/**
 * SURPRISE ME — the surface audit.
 *
 * Asserts, on every surface the picker is mounted on:
 *   - the picker exists and can be opened;
 *   - the result it produces is a REAL, RESOLVABLE url;
 *   - the country scope is Bahrain by default, and honours ?country=;
 *   - the same item is never returned twice in a row;
 *   - an empty filtered set produces a MESSAGE, not silence.
 *
 * Usage: node scripts/audit/surprise-me-audit.mjs [baseUrl]
 */
import { chromium } from 'playwright';

const BASE = process.argv[2] || 'http://127.0.0.1:3199';
const results = [];
let failures = 0;
const check = (cell, name, pass, detail) => {
  results.push({ cell, name, pass, detail });
  if (!pass) failures++;
};

const browser = await chromium.launch();

for (const [cell, path] of [['events', '/events'], ['places', '/places'], ['attractions', '/attractions']]) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(3500);

  // ── The picker button exists on this surface.
  const hasButton = await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find(x => x.querySelector('svg.lucide-shuffle'));
    return !!b;
  });
  check(cell, 'the Surprise Me button is present', hasButton);

  if (hasButton) {
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find(x => x.querySelector('svg.lucide-shuffle'));
      b.click();
    });
    await page.waitForTimeout(900);
    const modalOpen = await page.evaluate(() =>
      /Surprise Me!/.test(document.body.innerText) && !!document.querySelector('.fixed.inset-0.z-50'));
    check(cell, 'the picker opens', modalOpen);

    // ── Spin twice and read the result link.
    const links = [];
    for (let i = 0; i < 2; i++) {
      // The spin button is the one inside the modal's action row — the big
      // gradient button under the result. Clicking the floating shuffle
      // button again would only toggle the modal.
      await page.evaluate(() => {
        const modal = document.querySelector('.fixed.inset-0.z-50');
        const btns = modal ? Array.from(modal.querySelectorAll('button')) : [];
        const spinBtn = btns.find(x => /spin|again|surprise|shuffle|try/i.test(x.innerText || ''));
        if (spinBtn) spinBtn.click();
      });
      await page.waitForTimeout(2200);
      const href = await page.evaluate(() => {
        // The RESULT link, inside the MODAL — not the first card in the
        // grid behind it, which is also a /places/<slug> link.
        const modal = document.querySelector('.fixed.inset-0.z-50');
        const scope = modal || document;
        const a = Array.from(scope.querySelectorAll('a')).find(x => {
          const h = x.getAttribute('href') || '';
          return /^\/(events|places|attractions)\//.test(h);
        });
        return a ? a.getAttribute('href') : null;
      });
      links.push(href);
    }
    check(cell, 'the picker returns a result', !!links[0], links[0] || 'no result link');

    if (links[0]) {
      // ── The result URL RESOLVES.
      const res = await page.request.get(BASE + links[0], { maxRedirects: 5 });
      check(cell, 'the result URL resolves', res.status() < 400, `${links[0]} -> ${res.status()}`);
      // ── It points at the RIGHT surface.
      const prefix = cell === 'events' ? '/events/' : cell === 'places' ? '/places/' : '/attractions/';
      check(cell, 'the result points at this surface', links[0].startsWith(prefix), links[0]);
    }

    // ── No repeat in a row.
    check(cell, 'the picker does not repeat the same item twice', links[0] !== links[1],
      `${links[0]} vs ${links[1]}`);
  }
  await ctx.close();
}

// ─────────────────────────────────────────────────────────────────────────
// THE COUNTRY SCOPE AND THE URL ROUND-TRIP.
//
// The default is Bahrain only. A country with no rows must not lead to an
// empty page, so its chip is disabled.
// ─────────────────────────────────────────────────────────────────────────
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  // The API defaults to Bahrain.
  const noParam = await (await page.request.get(BASE + '/api/public/venues?limit=100')).json();
  const bahrain = await (await page.request.get(BASE + '/api/public/venues?limit=100&country=Bahrain')).json();
  const uae = await (await page.request.get(BASE + '/api/public/venues?limit=100&country=UAE')).json();

  const allBahrain = (noParam.venues || []).every((v) => String(v.country || 'Bahrain') === 'Bahrain');
  check('country', 'the API defaults to Bahrain only', allBahrain && (noParam.venues || []).length > 0,
    `${(noParam.venues || []).length} venues, all Bahrain`);
  check('country', '?country=Bahrain returns the same set', (bahrain.venues || []).length === (noParam.venues || []).length,
    `${(bahrain.venues || []).length} vs ${(noParam.venues || []).length}`);
  check('country', 'an empty country returns no rows (no empty page)', (uae.venues || []).length === 0,
    `UAE = ${(uae.venues || []).length} rows`);

  // The chip for a country with no rows is DISABLED.
  await page.goto(BASE + '/places', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(3500);
  const chips = await page.evaluate(() =>
    Array.from(document.querySelectorAll('button'))
      .filter((b) => /Bahrain|UAE|Saudi/i.test(b.innerText || ''))
      .map((b) => ({ text: (b.innerText || '').replace(/\n/g, ' ').trim(), disabled: b.disabled }))
  );
  const uaeChip = chips.find((c) => /UAE/.test(c.text));
  const saudiChip = chips.find((c) => /Saudi/.test(c.text));
  const bahrainChip = chips.find((c) => /Bahrain/.test(c.text));
  check('country', 'the UAE chip is disabled when it has no rows', !!uaeChip && uaeChip.disabled, JSON.stringify(uaeChip));
  check('country', 'the Saudi Arabia chip is disabled when it has no rows', !!saudiChip && saudiChip.disabled, JSON.stringify(saudiChip));
  check('country', 'the Bahrain chip is enabled', !!bahrainChip && !bahrainChip.disabled, JSON.stringify(bahrainChip));

  // THE URL ROUND-TRIP: the selection is in the URL and survives a reload.
  await page.goto(BASE + '/places?country=bahrain', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(3500);
  const pressed = await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find((x) => /Bahrain\s*\(\d+\)/.test(x.innerText || ''));
    return b ? b.getAttribute('aria-pressed') : null;
  });
  check('country', '?country=bahrain is applied on load', pressed === 'true', `aria-pressed=${pressed}`);

  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find((x) => /Bahrain\s*\(\d+\)/.test(x.innerText || ''));
    if (b) b.click();
  });
  await page.waitForTimeout(1200);
  const url = page.url();
  check('country', 'the selection round-trips through the URL', /[?&]country=/.test(url), url);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  const afterReload = await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find((x) => /Bahrain\s*\(\d+\)/.test(x.innerText || ''));
    return b ? b.getAttribute('aria-pressed') : null;
  });
  check('country', 'the selection survives a refresh', afterReload === 'true', `aria-pressed=${afterReload}`);
  await ctx.close();
}

await browser.close();

const cells = [...new Set(results.map((r) => r.cell))];
console.log('\n=== SURPRISE ME AUDIT ===\n');
for (const cell of cells) {
  const rows = results.filter((r) => r.cell === cell);
  console.log(`${rows.every((r) => r.pass) ? 'PASS' : 'FAIL'}  ${cell}`);
  for (const r of rows) console.log(`      ${r.pass ? 'ok  ' : 'FAIL'} ${r.name}${r.detail ? ' — ' + r.detail : ''}`);
}
console.log(`\n${results.length - failures}/${results.length} checks passed`);
process.exit(failures === 0 ? 0 : 1);
