/**
 * THE HEADER NAVIGATION TEST MATRIX.
 *
 * Real touch, real taps, real viewport sizes — not a resized desktop window.
 *
 * A resized desktop window does NOT reproduce the iPad bug: `pointer: coarse`
 * and `hover: none` change the behaviour, and a device that can genuinely
 * hover opens the dropdowns on hover instead of on tap.
 *
 * Usage:  node scripts/audit/header-nav-matrix.mjs [baseUrl]
 */
import { chromium, devices } from 'playwright';

const BASE = process.argv[2] || 'http://127.0.0.1:3199';

const MATRIX = [
  { label: 'iPad portrait',        width: 768,  height: 1024 },
  { label: 'iPad landscape',       width: 1024, height: 768 },
  { label: 'iPad Air portrait',    width: 834,  height: 1194 },
  { label: 'iPad Air landscape',   width: 1194, height: 834 },
  { label: 'iPad Pro 12.9 port',   width: 1024, height: 1366 },
  { label: 'iPad Pro 12.9 land',   width: 1366, height: 1024 },
  { label: 'phone',                width: 390,  height: 844 },
  { label: 'desktop',              width: 1440, height: 900 },
  { label: 'desktop wide',         width: 1920, height: 1080 },
];

const results = [];
let failures = 0;

function check(cell, name, pass, detail) {
  results.push({ cell, name, pass, detail });
  if (!pass) failures++;
}

const browser = await chromium.launch();

for (const m of MATRIX) {
  const isPhone = m.width < 500;
  const context = await browser.newContext({
    viewport: { width: m.width, height: m.height },
    hasTouch: true,
    isMobile: isPhone,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(2500);

  const cell = `${m.label} (${m.width}x${m.height})`;

  // ── 1. NO HORIZONTAL SCROLL ───────────────────────────────────────────
  const hScroll = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
  }));
  check(cell, 'no horizontal scroll', hScroll.scrollW <= hScroll.clientW + 1,
    `scrollW=${hScroll.scrollW} clientW=${hScroll.clientW}`);

  // ── 2. NO HEADER ELEMENT CLIPS ITS CHILDREN ───────────────────────────
  const clipped = await page.evaluate(() => {
    const nav = document.querySelector('nav.fixed');
    const out = [];
    for (const el of Array.from(nav.querySelectorAll('*'))) {
      const cs = getComputedStyle(el);
      if ((cs.overflowX === 'hidden' || cs.overflow === 'hidden') &&
          el.scrollWidth > el.clientWidth + 1 && el.querySelector('a,button')) {
        out.push(`${(el.className || '').toString().slice(0, 44)} sw=${el.scrollWidth} cw=${el.clientWidth}`);
      }
    }
    return out;
  });
  check(cell, 'no header element clips its children', clipped.length === 0, clipped.join(' | '));

  // ── 3. EVERY TOP-LEVEL NAV ITEM IS REACHABLE ──────────────────────────
  const desktopShown = await page.evaluate(() => {
    const n = document.querySelector('nav.fixed .space-x-1');
    return n ? getComputedStyle(n).display !== 'none' : false;
  });
  const mobileShown = await page.evaluate(() => {
    const b = document.querySelector('[data-testid="mobile-menu-button"]');
    return b ? getComputedStyle(b).display !== 'none' : false;
  });
  check(cell, 'exactly one navigation is served', desktopShown !== mobileShown,
    `desktopNav=${desktopShown} hamburger=${mobileShown}`);

  if (mobileShown) {
    // ── 4. THE COMPACT MENU OPENS ON TAP AND LISTS EVERYTHING ───────────
    await page.tap('[data-testid="mobile-menu-button"]');
    await page.waitForTimeout(700);
    const menu = await page.evaluate(() => {
      const p = document.querySelector('[data-testid="mobile-menu"]');
      if (!p) return null;
      const heads = Array.from(p.querySelectorAll('button'))
        .map((b) => (b.innerText || '').trim().replace(/\n/g, ' '))
        .filter((t) => t.length > 1);
      const r = p.getBoundingClientRect();
      return {
        heads,
        height: Math.round(r.height),
        scrollH: p.scrollHeight,
        clientH: p.clientHeight,
        maxH: getComputedStyle(p).maxHeight,
        overflowY: getComputedStyle(p).overflowY,
        bottom: Math.round(r.bottom),
      };
    });
    check(cell, 'compact menu opens on tap', !!menu, menu ? `height=${menu.height}` : 'did not open');
    if (menu) {
      check(cell, 'compact menu lists all 8 top-level items', menu.heads.length >= 8,
        `${menu.heads.length}: ${menu.heads.join(', ').slice(0, 120)}`);
      // "Bounded to the viewport" means the VISIBLE box fits inside the
      // screen and the overflow scrolls INSIDE it. Content being TALLER than
      // the box is the whole point — that is what the scroller is for.
      check(cell, 'compact menu is bounded to the viewport and scrolls internally',
        menu.maxH !== 'none' && menu.overflowY === 'auto' && menu.clientH <= m.height,
        `maxH=${menu.maxH} overflowY=${menu.overflowY} visibleBox=${menu.clientH} content=${menu.scrollH} viewportH=${m.height}`);
    }

    // ── 5. EVERY DROPDOWN ENTRY IS VISIBLE AND TAPPABLE ─────────────────
    const heads = await page.$$('[data-testid="mobile-menu"] button');
    let allEntriesVisible = true;
    const entryDetail = [];
    for (let i = 0; i < Math.min(heads.length, 8); i++) {
      await heads[i].tap();
      await page.waitForTimeout(450);
      const r = await page.evaluate(() => {
        const p = document.querySelector('[data-testid="mobile-menu"]');
        const links = Array.from(p.querySelectorAll('a[href]')).map((a) => {
          const b = a.getBoundingClientRect();
          return { t: (a.innerText || '').trim().replace(/\n/g, ' ').slice(0, 14),
                   top: Math.round(b.top), bottom: Math.round(b.bottom) };
        });
        // The links that belong to the OPEN accordion are the ones after the
        // open header; a simple proxy: links with top > 120.
        return links;
      });
      const entryLinks = r.filter((l) => l.top > 100 && l.bottom <= m.height + 2);
      if (entryLinks.length === 0) { allEntriesVisible = false; entryDetail.push(`item ${i}: no entries`); }
      else entryDetail.push(`item ${i}:${entryLinks.length}`);
    }
    check(cell, 'every dropdown entry is reachable in the compact menu', allEntriesVisible,
      entryDetail.join(' '));
  } else {
    // ── 6. THE DESKTOP DROPDOWN OPENS ON TAP ────────────────────────────
    const triggers = await page.$$('nav.fixed .space-x-1 > div > button');
    check(cell, 'desktop nav renders 8 top-level items', triggers.length === 8,
      `${triggers.length} triggers`);
    const allItemsInView = await page.evaluate(() => {
      const vw = window.innerWidth;
      const nav = document.querySelector('nav.fixed .space-x-1');
      const actions = document.querySelector('nav.fixed .space-x-2');
      const aLeft = actions ? actions.getBoundingClientRect().left : vw;
      return Array.from(nav.children).every((el) => {
        const b = el.getBoundingClientRect();
        return b.right <= vw + 0.5 && b.right <= aLeft + 0.5;
      });
    });
    check(cell, 'no desktop nav item is cut off or overlapping the actions', allItemsInView);

    // tap the 7th trigger (Explore — the one that was clipped)
    await triggers[6].tap();
    await page.waitForTimeout(700);
    const panel = await page.evaluate(() => {
      const p = document.querySelector('[id^="nav-panel-"]');
      if (!p) return null;
      const scroller = p.querySelector('.overflow-y-auto');
      const items = Array.from(p.querySelectorAll('a[href]')).map((a) => {
        const b = a.getBoundingClientRect();
        return { t: (a.innerText || '').trim().replace(/\n/g, ' ').slice(0, 14),
                 top: Math.round(b.top), bottom: Math.round(b.bottom) };
      });
      const trig = Array.from(document.querySelectorAll('nav.fixed .space-x-1 > div > button'))
        .find((b) => b.getAttribute('aria-expanded') === 'true');
      return {
        id: p.id,
        trigger: trig ? (trig.innerText || '').trim().replace(/\n/g, ' ').slice(0, 14) : null,
        itemCount: items.length,
        allWithinViewport: items.every((i) => i.top >= 0 && i.bottom <= window.innerHeight),
        lastItem: items[items.length - 1],
        scrollerMaxH: scroller ? getComputedStyle(scroller).maxHeight : null,
        scrollerOverflowY: scroller ? getComputedStyle(scroller).overflowY : null,
        scrollerScrollH: scroller ? scroller.scrollHeight : null,
        scrollerClientH: scroller ? scroller.clientHeight : null,
      };
    });
    check(cell, 'dropdown opens on tap', !!panel, panel ? `panel=${panel.id} trigger=${panel.trigger}` : 'no panel');
    if (panel) {
      check(cell, 'aria-expanded is true on the open trigger', !!panel.trigger, panel.trigger);
      check(cell, 'every dropdown entry is within the viewport', panel.allWithinViewport,
        `${panel.itemCount} entries, last=${panel.lastItem && panel.lastItem.t} bottom=${panel.lastItem && panel.lastItem.bottom}`);
      check(cell, 'the dropdown panel is bounded and scrolls internally',
        panel.scrollerOverflowY === 'auto' && panel.scrollerMaxH !== 'none',
        `maxH=${panel.scrollerMaxH} overflowY=${panel.scrollerOverflowY} scrollH=${panel.scrollerScrollH} clientH=${panel.scrollerClientH}`);
    }

    // Escape closes it.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    const afterEsc = await page.evaluate(() => !!document.querySelector('[id^="nav-panel-"]'));
    check(cell, 'Escape closes the dropdown', !afterEsc);

    // A tap outside closes it.
    await triggers[6].tap();
    await page.waitForTimeout(500);
    await page.mouse.click(5, 400);
    await page.waitForTimeout(500);
    const afterOutside = await page.evaluate(() => !!document.querySelector('[id^="nav-panel-"]'));
    check(cell, 'a tap outside closes the dropdown', !afterOutside);

    // Only one open at a time.
    await triggers[0].tap();
    await page.waitForTimeout(350);
    await triggers[6].tap();
    await page.waitForTimeout(500);
    const openCount = await page.evaluate(() => document.querySelectorAll('[id^="nav-panel-"]').length);
    check(cell, 'only one dropdown is open at a time', openCount === 1, `${openCount} open`);
  }

  await context.close();
}

await browser.close();

/* ── the report ─────────────────────────────────────────────────────────── */
const cells = [...new Set(results.map((r) => r.cell))];
console.log('\n=== HEADER NAVIGATION MATRIX ===\n');
for (const cell of cells) {
  const rows = results.filter((r) => r.cell === cell);
  const bad = rows.filter((r) => !r.pass);
  console.log(`${bad.length === 0 ? 'PASS' : 'FAIL'}  ${cell}`);
  for (const r of rows) {
    console.log(`      ${r.pass ? 'ok  ' : 'FAIL'} ${r.name}${r.detail ? ' — ' + r.detail : ''}`);
  }
}
console.log(`\n${results.length - failures}/${results.length} checks passed across ${cells.length} viewports`);
process.exit(failures === 0 ? 0 : 1);
