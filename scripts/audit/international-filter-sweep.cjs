/**
 * THE LIVE SITE: TAP EVERY COUNTRY FILTER ON AN IPHONE VIEWPORT.
 *
 * The reported crash is on the /international country filters, on an
 * iPhone and an iPad. This taps every one of them, in Safari's
 * engine, and watches for the exception.
 */
const { webkit, devices } = require('/Users/cheypunova/repos/BahrainNights/node_modules/playwright-core');

(async () => {
  const b = await webkit.launch();
  const c = await b.newContext({ ...devices['iPhone 15'] });
  const p = await c.newPage();

  const errors = [];
  p.on('pageerror', (e) =>
    errors.push({
      theKind: 'PAGEERROR',
      theMsg: String(e.message).slice(0, 600),
      theStack: String(e.stack || '').split('\n').slice(0, 12).join('\n'),
    })
  );
  p.on('console', (m) => {
    const t = m.text();
    if (
      m.type() === 'error' &&
      !/interactive-widget|Failed to load resource|post message|Button failed/.test(t)
    ) {
      errors.push({ theKind: 'CONSOLE', theMsg: t.slice(0, 600), theStack: '' });
    }
  });

  const url = process.argv[2] || 'https://www.bahrainnights.com/international';
  await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(6000);

  const names = await p.evaluate(() =>
    [...document.querySelectorAll('button')]
      .map((b) => (b.textContent || '').trim())
      .filter((t) => /\(\d+\)/.test(t))
  );
  console.log('  the filters:', JSON.stringify(names));

  for (const n of names) {
    const before = errors.length;
    await p.evaluate((nm) => {
      const b = [...document.querySelectorAll('button')].find(
        (x) => (x.textContent || '').trim() === nm
      );
      if (b) b.click();
    }, n);
    await p.waitForTimeout(2200);
    const st = await p.evaluate(() => ({
      theHasErr: /Application error|client-side exception/i.test(document.body.innerText || ''),
      theCards: document.querySelectorAll('a[href^="/events/"]').length,
      theText: (document.body.innerText || '').slice(0, 90).replace(/\n+/g, ' | '),
    }));
    console.log(
      `  ${n.padEnd(24)} the errors: +${errors.length - before}  the app error: ${st.theHasErr}  the cards: ${st.theCards}`
    );
    if (errors.length > before) {
      const e = errors[before];
      console.log(`     ${e.theKind}: ${e.theMsg}`);
      if (e.theStack) console.log(e.theStack.split('\n').map((l) => '        ' + l).join('\n'));
    }
    if (st.theHasErr) {
      console.log('     the page text: ' + st.theText);
      break;
    }
  }

  await b.close();
})();
