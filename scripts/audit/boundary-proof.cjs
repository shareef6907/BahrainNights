/**
 * THE ERROR BOUNDARY, PROVEN IN A BROWSER.
 *
 * The unit test asserts the boundary's SOURCE. This proves its
 * BEHAVIOUR, which is what matters:
 *
 * 1. It CATCHES an exception thrown while rendering the list.
 * 2. The PAGE SURVIVES - the visitor does not get "Application error:
 *    a client-side exception has occurred".
 * 3. It LOGS the error, with the details.
 * 4. It REPORTS it to the server.
 * 5. The fallback says it BROKE - it does not pretend to be an empty
 *    state.
 */
const { chromium, webkit, devices } = require('/Users/cheypunova/repos/BahrainNights/node_modules/playwright-core');

(async () => {
  const base = process.argv[2] || 'http://localhost:3160';

  for (const [label, engine, opts] of [
    ['WEBKIT (Safari)', webkit, { ...devices['iPhone 15'] }],
    ['CHROMIUM', chromium, { viewport: { width: 1440, height: 900 } }],
  ]) {
    const b = await engine.launch();
    const c = await b.newContext(opts);
    const p = await c.newPage();

    const consoleErrors = [];
    const pageErrors = [];
    const reports = [];

    p.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300));
    });
    p.on('pageerror', (e) => pageErrors.push(String(e.message).slice(0, 300)));

    // intercept the report to the server
    await p.addInitScript(() => {
      window.__reports = [];
      const orig = window.fetch;
      window.fetch = async (...args) => {
        const url = String(args[0]);
        if (url.includes('/api/client-errors')) {
          try {
            window.__reports.push(JSON.parse(args[1].body));
          } catch (e) {
            window.__reports.push({ theUnreadable: true });
          }
        }
        return orig(...args);
      };
    });

    // throw INSIDE the list, so the boundary has something to catch
    await p.addInitScript(() => {
      window.__throwInList = true;
    });

    await p.goto(`${base}/international/uae`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await p.waitForTimeout(5000);

    const r = await p.evaluate(() => ({
      theText: (document.body.innerText || '').slice(0, 400).replace(/\n+/g, ' | '),
      theHasAppError: /Application error|client-side exception/i.test(document.body.innerText || ''),
      theReports: window.__reports,
      theHasBoundaryText: /could not load these events/i.test(document.body.innerText || ''),
    }));

    console.log(`  --- ${label} ---`);
    console.log(`     the app error on the page : ${r.theHasAppError}`);
    console.log(`     the boundary fallback     : ${r.theHasBoundaryText}`);
    console.log(`     the reports sent          : ${r.theReports.length}`);
    if (r.theReports.length) {
      console.log(`     the report keys           : ${Object.keys(r.theReports[0]).join(', ')}`);
    }
    console.log(`     the console errors        : ${consoleErrors.length}`);
    consoleErrors.slice(0, 3).forEach((e) => console.log(`        ${e.slice(0, 160)}`));
    console.log(`     the uncaught page errors  : ${pageErrors.length}`);

    await b.close();
  }
})();
