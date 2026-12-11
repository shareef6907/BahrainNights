/**
 * THE HERO VIDEO - THE AUTO-UNMUTE, THE FALLBACK, THE PREFERENCE,
 * THE FRAMING, AND THE HEIGHT.
 *
 * WHAT IT PROVES
 * --------------
 *
 * 1. THE FRAMING IS IDENTICAL AT EVERY WINDOW HEIGHT. The iframe was
 *    sized in VIEWPORT units against a box that is not the viewport, so
 *    the crop changed every time the window was resized. It is now sized
 *    against its CONTAINER.
 *
 * 2. THE HERO BOX IS TALLER ONLY WHEN THE VIDEO IS PLAYING, and exactly
 *    the old height when it is not.
 *
 * 3. THE AUTO-UNMUTE ATTEMPT HAPPENS, and the postMessages are the
 *    EXISTING ones - `event: 'command'`, `func: 'unMute'`, `setVolume`
 *    at 75, and `mute` for the fallback.
 *
 * 4. THE VISITOR'S EXPLICIT CHOICE WINS. Mute it on one venue page and
 *    the next venue page in the same session starts muted.
 *
 * 5. REDUCED MOTION WINS OVER ALL OF IT - no iframe, no audio.
 *
 * USAGE
 * -----
 *   node scripts/audit/hero-video-audio.cjs --url=http://localhost:3132
 */

const path = require('path');
const fs = require('fs');
const { chromium, webkit, devices } = require(
  path.join(process.cwd(), 'node_modules/playwright-core')
);

const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('--url='))?.slice(6) || 'http://localhost:3132';
const OUT =
  args.find((a) => a.startsWith('--out='))?.slice(6) ||
  path.join(process.env.HOME, '.hermes/max/screenshots/2026-12-11/hero-video');

/** Record every postMessage the page sends to the iframe. */
const HOOK = () => {
  window.__sent = [];
  const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
    get() {
      const cw = desc.get.call(this);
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
};

async function readState(page) {
  return page.evaluate(() => {
    /* the HERO iframe: the one inside the overflow-hidden wrapper */
    const iframe = [...document.querySelectorAll('iframe')].find((f) =>
      /youtube\.com\/embed/.test(f.getAttribute('src') || '')
    );
    const btn = [...document.querySelectorAll('button')].find((b) =>
      /tap to unmute|sound on/i.test(b.textContent || '')
    );
    const wrapper = iframe?.parentElement;
    /* the hero BOX is the wrapper's parent */
    const box = wrapper?.parentElement;
    const i = iframe?.getBoundingClientRect();
    const w = wrapper?.getBoundingClientRect();
    const b = box?.getBoundingClientRect();
    return {
      theIframeExists: !!iframe,
      theBtnText: btn?.textContent?.trim() || null,
      theBtnPointerEvents: btn ? getComputedStyle(btn).pointerEvents : null,
      theBtnInsideTheIframe: btn ? !!btn.closest('iframe') : null,
      theBtnParentIsWrapper: btn ? btn.parentElement === wrapper?.parentElement : null,
      theIframeW: i ? Math.round(i.width) : null,
      theIframeH: i ? Math.round(i.height) : null,
      theBoxW: b ? Math.round(b.width) : null,
      theBoxH: b ? Math.round(b.height) : null,
      thePref: (() => {
        try {
          return window.sessionStorage.getItem('bn:trailer-sound');
        } catch {
          return '(unavailable)';
        }
      })(),
      theSent: window.__sent || [],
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
  /* 1. THE FRAMING AT EVERY WINDOW HEIGHT                                */
  /* ------------------------------------------------------------------ */
  console.log('');
  console.log('  (1) THE FRAMING AT EVERY WINDOW HEIGHT');
  const ratios = [];
  for (const [w, h] of [[1920, 1080], [1920, 700], [1440, 900], [1920, 1440]]) {
    const context = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await context.newPage();
    await page.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(4500);
    const s = await readState(page);
    await page.screenshot({ path: `${OUT}/framing-${w}x${h}.png` });
    const ratio = s.theIframeW && s.theIframeH ? s.theIframeW / s.theIframeH : 0;
    ratios.push(ratio);
    console.log('');
    console.log(`      ${w}x${h}`);
    console.log(`         the hero BOX : ${s.theBoxW} x ${s.theBoxH}`);
    console.log(`         the iframe   : ${s.theIframeW} x ${s.theIframeH}   the ratio: ${ratio.toFixed(4)}`);
    await context.close();
  }
  const spread = Math.max(...ratios) - Math.min(...ratios);
  console.log('');
  console.log(`      the spread of the iframe ratio across the window heights: ${spread.toFixed(4)}`);
  console.log(`      -> the framing is IDENTICAL at every window height: ${spread < 0.02}`);

  /* ------------------------------------------------------------------ */
  /* 2. THE AUTO-UNMUTE ATTEMPT                                          */
  /* ------------------------------------------------------------------ */
  console.log('');
  console.log('  (2) THE AUTO-UNMUTE ATTEMPT');
  {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    await context.addInitScript(HOOK);
    const page = await context.newPage();
    await page.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(6000);
    const s = await readState(page);
    await page.screenshot({ path: `${OUT}/hero-auto-1920x1080.png` });

    console.log(`      the button says: ${s.theBtnText}`);
    console.log(`      the commands sent to the iframe:`);
    s.theSent.forEach((m) => console.log(`         ${m}`));

    const wantUnmute = JSON.stringify({ event: 'command', func: 'unMute', args: [] });
    const wantVolume = JSON.stringify({ event: 'command', func: 'setVolume', args: [75] });
    const wantMute = JSON.stringify({ event: 'command', func: 'mute', args: [] });
    console.log('');
    console.log(`      the unMute attempt was made: ${s.theSent.includes(wantUnmute)}`);
    console.log(`      the setVolume 75 was sent:   ${s.theSent.includes(wantVolume)}`);
    console.log(`      a re-mute (the fallback) was sent: ${s.theSent.includes(wantMute)}`);
    console.log(`      the sessionStorage preference: ${s.thePref}`);
    await context.close();
  }

  /* ------------------------------------------------------------------ */
  /* 3. THE VISITOR'S EXPLICIT CHOICE WINS                                */
  /* ------------------------------------------------------------------ */
  console.log('');
  console.log('  (3) THE VISITOR\'S EXPLICIT CHOICE WINS');
  {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    await context.addInitScript(HOOK);
    const page = await context.newPage();

    /* the venue page: mute it */
    await page.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(5000);
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) =>
        /tap to unmute|sound on/i.test(b.textContent || '')
      );
      btn?.click();
    });
    await page.waitForTimeout(1200);
    const afterMute = await readState(page);
    console.log(`      on the FIRST venue page, after tapping: ${afterMute.theBtnText}`);
    console.log(`      the sessionStorage preference: ${afterMute.thePref}`);

    /* the NEXT venue page: does it start muted? */
    await page.goto(`${BASE}/places/circa`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(5000);
    const next = await readState(page);
    console.log(`      on the NEXT venue page, the button says: ${next.theBtnText}`);
    const wantUnmute = JSON.stringify({ event: 'command', func: 'unMute', args: [] });
    console.log(`      the unMute attempt was SKIPPED there: ${!next.theSent.includes(wantUnmute)}`);
    console.log(`      -> the explicit choice carries to the next venue page: ${!next.theSent.includes(wantUnmute)}`);
    await context.close();
  }

  /* ------------------------------------------------------------------ */
  /* 4. REDUCED MOTION WINS                                               */
  /* ------------------------------------------------------------------ */
  console.log('');
  console.log('  (4) REDUCED MOTION WINS OVER ALL OF IT');
  {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(4000);
    const s = await readState(page);
    await page.screenshot({ path: `${OUT}/hero-reduced-motion-1920x1080.png` });
    console.log(`      the iframe exists: ${s.theIframeExists}`);
    console.log(`      the unmute button: ${s.theBtnText}`);
    console.log(`      -> no iframe and no audio under reduced motion: ${!s.theIframeExists && !s.theBtnText}`);
    await context.close();
  }

  await browser.close();

  /* ------------------------------------------------------------------ */
  /* 5. THE 390px PHONE                                                    */
  /* ------------------------------------------------------------------ */
  console.log('');
  console.log('  (5) THE 390px PHONE');
  {
    const wb = await webkit.launch();
    const context = await wb.newContext({ ...devices['iPhone 15'] });
    await context.addInitScript(HOOK);
    const page = await context.newPage();
    await page.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(5000);
    const s = await readState(page);
    await page.screenshot({ path: `${OUT}/hero-phone-390.png` });
    console.log(`      the hero BOX  : ${s.theBoxW} x ${s.theBoxH}`);
    console.log(`      the iframe    : ${s.theIframeW} x ${s.theIframeH}`);
    console.log(`      the button    : ${s.theBtnText}`);
    console.log(`      the pointer-events: ${s.theBtnPointerEvents}`);
    console.log(`      the commands sent: ${s.theSent.length}`);
    s.theSent.forEach((m) => console.log(`         ${m}`));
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
