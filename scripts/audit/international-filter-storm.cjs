/**
 * THE INTERNATIONAL FILTERS, TAPPED REPEATEDLY AND FAST.
 *
 * The reported crash: tapping through the country filters on an iPhone
 * or an iPad produces "Application error: a client-side exception has
 * occurred". A single tap of each filter, in order, does not
 * reproduce it. So this taps them FAST, repeatedly, in both directions,
 * which is what a user does - and it watches for the exception the
 * whole time.
 *
 * It also reports what the page looks like after each round, because
 * the grid's card count is itself evidence: if the grid keeps every
 * card in the DOM at opacity 0, the page is holding hundreds of
 * framer-motion layout animations alive, and that is exactly the
 * state that exhausts memory on a phone.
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
      theMsg: String(e.message).slice(0, 700),
      theStack: String(e.stack || '').split('\n').slice(0, 14).join('\n'),
    })
  );
  p.on('console', (m) => {
    const t = m.text();
    if (
      m.type() === 'error' &&
      !/interactive-widget|Failed to load resource|post message|Button failed/.test(t)
    ) {
      errors.push({ theKind: 'CONSOLE', theMsg: t.slice(0, 700), theStack: '' });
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

  // TAP THEM FAST, back and forth, three times over.
  for (let round = 1; round <= 3; round++) {
    for (const n of names) {
      const before = errors.length;
      await p.evaluate((nm) => {
        const b = [...document.querySelectorAll('button')].find(
          (x) => (x.textContent || '').trim() === nm
        );
        if (b) b.click();
      }, n);
      await p.waitForTimeout(120);
    }
    await p.waitForTimeout(1200);

    const st = await p.evaluate(() => {
      const grid = document.querySelector('.grid.grid-cols-1');
      const links = grid ? [...grid.querySelectorAll('a[href^="/events/"]')] : [];
      const opacity0 = links.filter((a) => getComputedStyle(a).opacity === '0').length;
      return {
        theHasErr: /Application error|client-side exception/i.test(document.body.innerText || ''),
        theLinks: links.length,
        theOpacity0: opacity0,
        theText: (document.body.innerText || '').slice(0, 90).replace(/\n+/g, ' | '),
      };
    });
    console.log(
      `  the round ${round}: the errors: ${errors.length}  the app error: ${st.theHasErr}  the links in the DOM: ${st.theLinks}  at opacity 0: ${st.theOpacity0}`
    );
    if (errors.length) {
      const e = errors[0];
      console.log(`     ${e.theKind}: ${e.theMsg}`);
      if (e.theStack) console.log(e.theStack.split('\n').map((l) => '        ' + l).join('\n'));
      break;
    }
    if (st.theHasErr) {
      console.log('     the page text: ' + st.theText);
      break;
    }
  }

  await b.close();
})();
