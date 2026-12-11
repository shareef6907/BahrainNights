/**
 * THE SOUND PREFERENCE - THE ONE-CLICK MUTE AND THE CARRY.
 *
 * WHAT IT PROVES
 * --------------
 *
 * The visitor must be able to MUTE with ONE click, and that choice must
 * carry to the next venue page in the session.
 *
 * The test drives the REAL player state rather than a mock: the button
 * is clicked, and the preference in sessionStorage is read back. The
 * next venue page is then loaded in the SAME session, and the button
 * and the commands sent are read there.
 *
 * The audio in this environment is blocked, so the auto-unmute falls
 * back to muted - which is the case the brief cares about most: a
 * visitor who explicitly mutes must not get an auto-unmute attempt on
 * the next page.
 *
 * USAGE
 * -----
 *   node scripts/audit/hero-sound-preference.cjs --url=http://localhost:3134
 */

const path = require('path');
const { chromium } = require(path.join(process.cwd(), 'node_modules/playwright-core'));

const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('--url='))?.slice(6) || 'http://localhost:3134';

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
            return (...a) => {
              window.__sent.push(String(a[0]));
              return target.postMessage(...a);
            };
          }
          const v = target[prop];
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
    },
  });
};

const read = (page) =>
  page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) =>
      /tap to unmute|sound on/i.test(b.textContent || '')
    );
    let pref = '(unavailable)';
    try {
      pref = window.sessionStorage.getItem('bn:trailer-sound');
    } catch {
      /* ignore */
    }
    const wantUnmute = JSON.stringify({ event: 'command', func: 'unMute', args: [] });
    const sent = window.__sent || [];
    return {
      theText: btn?.textContent?.trim() || null,
      thePref: pref,
      theUnmuteAttempted: sent.includes(wantUnmute),
      theMuteSent: sent.includes(JSON.stringify({ event: 'command', func: 'mute', args: [] })),
      theCommands: sent.filter(
        (x) => x.includes('"command"') && !x.includes('addEventListener')
      ),
    };
  });

(async () => {
  console.log('');
  console.log('='.repeat(78));
  console.log(`  THE SOUND PREFERENCE — ${BASE}`);
  console.log('='.repeat(78));

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await context.addInitScript(HOOK);
  const page = await context.newPage();

  /* ---- the first venue page ---- */
  await page.goto(`${BASE}/places/bh-nights`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(5500);
  const first = await read(page);
  console.log('');
  console.log('  THE FIRST VENUE PAGE');
  console.log(`     the button says  : ${first.theText}`);
  console.log(`     the preference   : ${first.thePref}`);
  console.log(`     the unMute attempt was made: ${first.theUnmuteAttempted}`);
  console.log('     the commands:');
  first.theCommands.forEach((c) => console.log(`        ${c}`));

  /* ---- click until it is MUTED (the state the visitor wants) ---- */
  console.log('');
  console.log('  CLICKING UNTIL IT IS MUTED');
  let clicks = 0;
  let state = first;
  while (clicks < 4 && state.theText !== 'Tap to Unmute') {
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) =>
        /tap to unmute|sound on/i.test(b.textContent || '')
      );
      btn?.click();
    });
    await page.waitForTimeout(1000);
    clicks++;
    state = await read(page);
    console.log(`     click ${clicks}: the button now says "${state.theText}"   the preference: ${state.thePref}`);
  }

  console.log('');
  console.log(`  -> the clicks needed to reach MUTED: ${clicks}`);
  console.log(`  -> the preference written: ${state.thePref}`);
  console.log(`  -> the preference is 'off' (the visitor muted it): ${state.thePref === 'off'}`);

  /* ---- the NEXT venue page, SAME session ---- */
  console.log('');
  console.log('  THE NEXT VENUE PAGE, SAME SESSION');
  await page.goto(`${BASE}/places/circa`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(5500);
  const next = await read(page);
  console.log(`     the button says  : ${next.theText}`);
  console.log(`     the preference   : ${next.thePref}`);
  console.log(`     the unMute attempt was made: ${next.theUnmuteAttempted}`);
  console.log('     the commands:');
  next.theCommands.forEach((c) => console.log(`        ${c}`));
  console.log('');
  console.log(
    `  -> the explicit mute carries to the next venue page: ${
      next.thePref === 'off' && !next.theUnmuteAttempted
    }`
  );

  /* ---- a FRESH session: the auto-unmute is attempted again ---- */
  console.log('');
  console.log('  A FRESH SESSION (the preference is gone)');
  const fresh = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await fresh.addInitScript(HOOK);
  const fp = await fresh.newPage();
  await fp.goto(`${BASE}/places/circa`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await fp.waitForTimeout(5500);
  const f = await read(fp);
  console.log(`     the preference   : ${f.thePref}`);
  console.log(`     the unMute attempt was made: ${f.theUnmuteAttempted}`);
  console.log(`  -> a fresh session attempts the auto-unmute again: ${f.theUnmuteAttempted}`);

  await browser.close();
  console.log('');
  console.log('='.repeat(78));
  console.log('');
})().catch((e) => {
  console.error('  THE PROBE FAILED:', e);
  process.exit(2);
});
