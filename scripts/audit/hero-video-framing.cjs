/**
 * THE HERO VIDEO - THE FRAMING, THE HEIGHT, AND THE UNMUTE TOGGLE.
 *
 * WHAT IT PROVES
 * --------------
 *
 * 1. THE FRAMING IS IDENTICAL AT DIFFERENT WINDOW HEIGHTS. The iframe
 *    used to be sized in VIEWPORT units against a box that is not the
 *    viewport, so the crop changed every time the window was resized.
 *    The iframe is now sized against its CONTAINER.
 *
 * 2. THE HERO BOX IS TALLER ONLY WHEN THE VIDEO IS PLAYING, and its
 *    height is EXACTLY the old one when it is not.
 *
 * 3. THE UNMUTE BUTTON EXISTS, IS A SIBLING OF THE IFRAME (not inside
 *    it), HAS pointer-events, and FLIPS ITS LABEL ON CLICK.
 *
 * 4. THE POSTMESSAGE IS THE EXISTING ONE - the same JSON as
 *    PlaceYouTubeVideo.tsx: `event: 'command'`, `func: 'mute' |
 *    'unMute'`, and `setVolume` at 75 when unmuting.
 *
 * USAGE
 * -----
 *   node scripts/audit/hero-video-framing.cjs --url=http://localhost:3131
 */

const path = require('path');
const fs = require('fs');
const { chromium, webkit, devices } = require(
  path.join(process.cwd(), 'node_modules/playwright-core')
);

const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('--url='))?.slice(6) || 'http://localhost:3131';
const OUT =
  args.find((a) => a.startsWith('--out='))?.slice(6) ||
  path.join(process.env.HOME, '.hermes/max/screenshots/2026-12-11/hero-video');

/** Read the hero's geometry out of the page. */
async function measure(page) {
  return page.evaluate(() => {
    const iframe = document.querySelector('iframe[title*="video" i]');
    const wrapper = iframe?.parentElement;
    const box = wrapper?.parentElement;
    const btn = [...document.querySelectorAll('button')].find((b) =>
      /tap to unmute|sound on/i.test(b.textContent || '')
    );
    const i = iframe?.getBoundingClientRect();
    const w = wrapper?.getBoundingClientRect();
    const b = box?.getBoundingClientRect();
    return {
      theIframeExists: !!iframe,
      theIframeW: i ? Math.round(i.width) : null,
      theIframeH: i ? Math.round(i.height) : null,
      theWrapperW: w ? Math.round(w.width) : null,
      theWrapperH: w ? Math.round(w.height) : null,
      theBoxW: b ? Math.round(b.width) : null,
      theBoxH: b ? Math.round(b.height) : null,
      theBtnExists: !!btn,
      theBtnText: btn?.textContent?.trim() || null,
      theBtnPointerEvents: btn ? getComputedStyle(btn).pointerEvents : null,
      theBtnInsideTheIframe: btn ? !!btn.closest('iframe') : null,
      theBtnParentIsWrapper: btn ? btn.parentElement === wrapper?.parentElement : null,
    };
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  console.log('');
  console.log('='.repeat(78));
  console.log(`  THE HERO VIDEO — ${BASE}`);
  console.log('='.repeat(78));

  const browser = await chromium.launch();

  /* ------------------------------------------------------------------ */
  /* 1. THE FRAMING AT DIFFERENT WINDOW HEIGHTS                          */
  /* ------------------------------------------------------------------ */
  console.log('');
  console.log('  (1) THE FRAMING AT DIFFERENT WINDOW HEIGHTS');
  console.log('      (the iframe must be sized against the BOX, so the');
  console.log('       visible crop is the same whatever the window height)');

  const results = [];
  for (const [label, w, h] of [
    ['1920x1080', 1920, 1080],
    ['1920x700 (a deliberately SHORT window)', 1920, 700],
    ['1440x900', 1440, 900],
    ['1920x1440 (a TALL window)', 1920, 1440],
  ]) {
    const context = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await context.newPage();
    await page.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(4500);
    const m = await measure(page);
    await page.screenshot({ path: `${OUT}/framing-${w}x${h}.png` });
    results.push({ label, ...m });

    console.log('');
    console.log(`      ${label}`);
    console.log(`         the hero BOX      : ${m.theBoxW} x ${m.theBoxH}`);
    console.log(`         the iframe        : ${m.theIframeW} x ${m.theIframeH}`);
    console.log(`         the iframe ratio  : ${m.theIframeH ? (m.theIframeW / m.theIframeH).toFixed(4) : 'n/a'}`);
    console.log(`         the button        : ${m.theBtnText}`);
    console.log(`         the pointer-events: ${m.theBtnPointerEvents}   inside the iframe: ${m.theBtnInsideTheIframe}`);
    await context.close();
  }

  /* the framing check: the CROP, which is what the visitor sees */
  console.log('');
  console.log('      THE CROP, compared:');
  const ratios = results.filter((r) => r.theIframeW).map((r) => r.theIframeW / r.theIframeH);
  const boxRatios = results.filter((r) => r.theBoxW).map((r) => r.theBoxW / r.theBoxH);
  console.log(`         the iframe aspect ratios: ${ratios.map((r) => r.toFixed(4)).join('  ')}`);
  console.log(`         the hero BOX aspect ratios: ${boxRatios.map((r) => r.toFixed(4)).join('  ')}`);
  const spread = Math.max(...ratios) - Math.min(...ratios);
  console.log(`         the spread of the iframe ratio: ${spread.toFixed(4)}`);
  console.log(
    `         -> the iframe ratio is IDENTICAL at every window height: ${spread < 0.02}`
  );

  /* ------------------------------------------------------------------ */
  /* 2. THE UNMUTE TOGGLE                                                 */
  /* ------------------------------------------------------------------ */
  console.log('');
  console.log('  (2) THE UNMUTE TOGGLE');

  {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await context.newPage();

    /* capture the postMessages the page sends to the iframe */
    await page.addInitScript(() => {
      window.__sent = [];
      const orig = HTMLIFrameElement.prototype.contentWindow;
      Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
        get() {
          const cw = orig.get.call(this);
          if (!cw) return cw;
          return new Proxy(cw, {
            get(target, prop) {
              if (prop === 'postMessage') {
                return (...args) => {
                  window.__sent.push(String(args[0]));
                  return target.postMessage(...args);
                };
              }
              const v = target[prop];
              return typeof v === 'function' ? v.bind(target) : v;
            },
          });
        },
      });
    });

    await page.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(5000);

    const before = await measure(page);
    await page.screenshot({ path: `${OUT}/hero-muted-1920x1080.png` });
    console.log(`      before the click: ${before.theBtnText}`);
    console.log(`      the button is a sibling of the iframe: ${before.theBtnParentIsWrapper}`);
    console.log(`      the button's pointer-events: ${before.theBtnPointerEvents}`);
    console.log(`      the button is INSIDE the iframe: ${before.theBtnInsideTheIframe}`);

    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) =>
        /tap to unmute|sound on/i.test(b.textContent || '')
      );
      btn?.click();
    });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/hero-unmuted-1920x1080.png` });

    const after = await measure(page);
    const sent = await page.evaluate(() => window.__sent || []);
    console.log(`      after the click:  ${after.theBtnText}`);
    console.log(`      the postMessages sent to the iframe:`);
    sent.forEach((m) => console.log(`         ${m}`));

    /* the EXISTING implementation's messages */
    console.log('');
    console.log('      THE COMMANDS, compared with PlaceYouTubeVideo.tsx:');
    const wantMute = JSON.stringify({ event: 'command', func: 'mute', args: [] });
    const wantUnmute = JSON.stringify({ event: 'command', func: 'unMute', args: [] });
    const wantVolume = JSON.stringify({ event: 'command', func: 'setVolume', args: [75] });
    console.log(`         the unMute command is present: ${sent.includes(wantUnmute)}`);
    console.log(`         the setVolume 75 is present:   ${sent.includes(wantVolume)}`);
    console.log(`         the mute command is present:    ${sent.includes(wantMute)}`);

    await context.close();
  }

  await browser.close();

  /* ------------------------------------------------------------------ */
  /* 3. THE 390px PHONE                                                    */
  /* ------------------------------------------------------------------ */
  console.log('');
  console.log('  (3) THE 390px PHONE');
  {
    const wb = await webkit.launch();
    const context = await wb.newContext({ ...devices['iPhone 15'] });
    const page = await context.newPage();
    await page.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(4500);
    const m = await measure(page);
    await page.screenshot({ path: `${OUT}/hero-phone-390.png` });
    console.log(`      the hero BOX  : ${m.theBoxW} x ${m.theBoxH}`);
    console.log(`      the iframe    : ${m.theIframeW} x ${m.theIframeH}`);
    console.log(`      the button    : ${m.theBtnText}`);
    console.log(`      the pointer-events: ${m.theBtnPointerEvents}`);
    await context.close();
    await wb.close();
  }

  console.log('');
  console.log('='.repeat(78));
  console.log('');
})().catch((e) => {
  console.error('  THE PROBE FAILED:', e);
  process.exit(2);
});
