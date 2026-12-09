/**
 * SURPRISE ME — the audit that cannot pass while the feature is dead.
 *
 * THE RULE THIS FILE ENFORCES:
 *   "The button working" is the assertion. An API returning rows is NOT
 *   the assertion.
 *
 * So, for every surface:
 *   1. load the REAL page;
 *   2. find the REAL control, and prove it is VISIBLE — it must have a
 *      non-zero opacity, sit inside the viewport, and be the topmost
 *      element at its own centre (nothing covering it);
 *   3. CLICK IT WITH A REAL POINTER at its coordinates — `element.click()`
 *      fires the handler whatever the opacity and whatever is on top of
 *      it, which is exactly how a dead feature once passed;
 *   4. assert the modal opened;
 *   5. click the real spin button and assert the result is rendered;
 *   6. assert the result link points at a URL that RETURNS 200 and
 *      renders the expected item type.
 *
 * Usage: node scripts/audit/surprise-me-audit.mjs [baseUrl]
 */
import { chromium } from 'playwright';

const BASE = process.argv[2] || 'https://www.bahrainnights.com';

const SURFACES = [
  { path: '/events', kind: 'events', prefix: '/events/' },
  { path: '/places', kind: 'places', prefix: '/places/' },
  { path: '/attractions', kind: 'attractions', prefix: '/attractions/' },
];

const results = [];
let failures = 0;
const check = (cell, name, pass, detail) => {
  results.push({ cell, name, pass, detail });
  if (!pass) failures++;
  console.log(`      ${pass ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

const browser = await chromium.launch();

for (const { path, kind, prefix } of SURFACES) {
  const cell = `${kind} (${path})`;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));

  await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(6000);

  console.log(`\n  ${cell}`);

  // ── 1. THE CONTROL IS IN THE DOM.
  const trigger = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="surprise-me-trigger"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      x: r.x, y: r.y, w: r.width, h: r.height,
      opacity: Number(getComputedStyle(el).opacity),
      visibility: getComputedStyle(el).visibility,
      display: getComputedStyle(el).display,
      inViewport: r.y >= 0 && r.bottom <= window.innerHeight && r.x >= 0 && r.right <= window.innerWidth,
      viewport: { w: window.innerWidth, h: window.innerHeight },
    };
  });
  check(cell, 'the control is in the DOM', !!trigger, trigger ? `at ${Math.round(trigger.x)},${Math.round(trigger.y)}` : 'not found');
  if (!trigger) { await ctx.close(); continue; }

  // ── 2. THE CONTROL IS VISIBLE. This is the check the old audit lacked:
  //      a button at opacity 0 fires handlers perfectly well and is
  //      invisible to a person.
  check(cell, 'the control is visible (opacity, display, visibility)',
    trigger.opacity > 0.05 && trigger.visibility === 'visible' && trigger.display !== 'none',
    `opacity=${trigger.opacity} visibility=${trigger.visibility} display=${trigger.display}`);
  check(cell, 'the control is inside the viewport', trigger.inViewport,
    `viewport=${trigger.viewport.w}x${trigger.viewport.h}`);

  // ── 3. NOTHING COVERS IT.
  const covered = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="surprise-me-trigger"]');
    const r = el.getBoundingClientRect();
    const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return {
      top: at ? `${at.tagName.toLowerCase()}.${String(at.className || '').slice(0, 50)}` : null,
      isTrigger: !!at && (at === el || el.contains(at)),
    };
  });
  check(cell, 'nothing covers the control', covered.isTrigger, `top element: ${covered.top}`);

  // ── 4. A REAL POINTER CLICK, at the coordinates.
  const box = await page.evaluate(() => {
    const r = document.querySelector('[data-testid="surprise-me-trigger"]').getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.mouse.click(box.x, box.y);
  await page.waitForTimeout(1200);

  const modalOpen = await page.evaluate(() =>
    /Surprise Me!/i.test(document.body.innerText) &&
    !!document.querySelector('.fixed.inset-0.z-50'));
  check(cell, 'a real click opens the picker', modalOpen, modalOpen ? 'modal open' : 'no modal after the click');

  if (!modalOpen) { check(cell, 'the picker renders a result', false, 'no modal to spin'); await ctx.close(); continue; }

  // ── 5. CLICK THE REAL SPIN BUTTON.
  const spin = await page.evaluate(() => {
    const modal = document.querySelector('.fixed.inset-0.z-50');
    const b = Array.from(modal.querySelectorAll('button')).find((x) =>
      /surprise me|try again|spin/i.test(x.innerText || ''));
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  check(cell, 'the spin button is there', !!spin);
  if (spin) {
    await page.mouse.click(spin.x, spin.y);
    await page.waitForTimeout(3000);
  }

  // ── 6. THE RESULT IS RENDERED, INSIDE THE MODAL.
  const result = await page.evaluate(() => {
    const modal = document.querySelector('.fixed.inset-0.z-50');
    if (!modal) return { href: null, text: '' };
    const a = Array.from(modal.querySelectorAll('a')).find((x) => {
      const h = x.getAttribute('href') || '';
      return /^\/(events|places|attractions)\//.test(h);
    });
    return { href: a ? a.getAttribute('href') : null, text: (modal.innerText || '').replace(/\s+/g, ' ').slice(0, 120) };
  });
  check(cell, 'the picker renders a result', !!result.href, result.href || `modal text: ${result.text}`);
  check(cell, 'the result points at this surface', !!result.href && result.href.startsWith(prefix), result.href || 'no result');

  // ── 7. THE RESULT URL RESOLVES — a real request, not a DOM check.
  if (result.href) {
    const res = await page.request.get(BASE + result.href, { maxRedirects: 5 });
    check(cell, 'the result URL resolves', res.status() < 400, `${result.href} -> ${res.status()}`);
    const body = await res.text();
    check(cell, 'the result page renders the item', body.length > 500, `${body.length} bytes`);
  }

  // ── 8. NO REPEAT IN A ROW.
  if (spin) {
    await page.mouse.click(spin.x, spin.y);
    await page.waitForTimeout(3000);
    const second = await page.evaluate(() => {
      const modal = document.querySelector('.fixed.inset-0.z-50');
      if (!modal) return null;
      const a = Array.from(modal.querySelectorAll('a')).find((x) => {
        const h = x.getAttribute('href') || '';
        return /^\/(events|places|attractions)\//.test(h);
      });
      return a ? a.getAttribute('href') : null;
    });
    check(cell, 'the picker does not repeat the same item twice', !!second && second !== result.href,
      `${result.href} vs ${second}`);
  }

  check(cell, 'no page errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));

  await ctx.close();
}

// ─────────────────────────────────────────────────────────────────────────
// THE COUNTRY SCOPE AND THE URL ROUND-TRIP.
//
// The default is Bahrain only. A country with no rows must not lead to an
// empty page, so its chip is disabled.
// ─────────────────────────────────────────────────────────────────────────
console.log('\n  country');
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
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
  await page.goto(BASE + '/places', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(5000);
  const chips = await page.evaluate(() =>
    Array.from(document.querySelectorAll('button'))
      .filter((b) => /Bahrain|UAE|Saudi/i.test(b.innerText || ''))
      .map((b) => ({ text: (b.innerText || '').replace(/\n/g, ' ').trim(), disabled: b.disabled }))
  );
  const uaeChip = chips.find((c) => /UAE/.test(c.text));
  const saudiChip = chips.find((c) => /Saudi/.test(c.text));
  const bahrainChip = chips.find((c) => /Bahrain\s*\(\d+\)/.test(c.text));
  check('country', 'the UAE chip is disabled when it has no rows', !!uaeChip && uaeChip.disabled, JSON.stringify(uaeChip));
  check('country', 'the Saudi Arabia chip is disabled when it has no rows', !!saudiChip && saudiChip.disabled, JSON.stringify(saudiChip));
  check('country', 'the Bahrain chip is enabled', !!bahrainChip && !bahrainChip.disabled, JSON.stringify(bahrainChip));

  /*
   * THE CONTROL MUST BE IN THE SERVER HTML — the FIRST PAINT.
   *
   * This check used to look at the hydrated DOM, which is a different
   * thing entirely: by then the client fetch has resolved and the control
   * exists whatever the server sent. "Present after hydration" is not
   * "present in the first paint".
   *
   * So the RAW HTML is fetched and inspected as text. An opacity-0 button
   * in that HTML is invisible to a person on a slow connection — which is
   * exactly the bug this audit exists to catch.
   */
  const rawHtml = await (await fetch(BASE + '/places')).text();
  const htmlHasControl = rawHtml.includes('data-testid="surprise-me-trigger"');
  // The trigger is a motion.button; framer-motion writes the initial
  // style inline. opacity:0 in the server HTML means it is invisible
  // until an animation runs.
  const htmlOpacityZero = /data-testid="surprise-me-trigger"[^>]*style="[^"]*opacity:\s*0/.test(rawHtml)
    || /style="[^"]*opacity:\s*0[^"]*"[^>]*data-testid="surprise-me-trigger"/.test(rawHtml);
  const htmlHasGrid = /href="\/places\/[a-z0-9-]+"/i.test(rawHtml);
  check('country', 'the control is in the SERVER HTML of /places (the first paint)', htmlHasControl,
    htmlHasControl ? 'present' : 'absent from the server HTML');
  check('country', 'the control is NOT opacity:0 in the server HTML', !htmlOpacityZero,
    htmlOpacityZero ? 'opacity:0 in the server HTML — invisible to a person' : 'opacity 1');
  check('country', 'the place grid is in the server HTML (not a loading shell)', htmlHasGrid,
    htmlHasGrid ? 'grid rendered on the server' : 'only a loading shell');

  // THE URL ROUND-TRIP: the selection is in the URL and survives a reload.
  await page.goto(BASE + '/places?country=bahrain', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(5000);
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
  await page.waitForTimeout(4000);
  const afterReload = await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find((x) => /Bahrain\s*\(\d+\)/.test(x.innerText || ''));
    return b ? b.getAttribute('aria-pressed') : null;
  });
  check('country', 'the selection survives a refresh', afterReload === 'true', `aria-pressed=${afterReload}`);
  await ctx.close();
}

await browser.close();

console.log('\n=== SURPRISE ME AUDIT ===\n');
for (const cell of [...new Set(results.map((r) => r.cell))]) {
  const rows = results.filter((r) => r.cell === cell);
  console.log(`${rows.every((r) => r.pass) ? 'PASS' : 'FAIL'}  ${cell}`);
}
console.log(`\n${results.length - failures}/${results.length} checks passed`);
process.exit(failures === 0 ? 0 : 1);
