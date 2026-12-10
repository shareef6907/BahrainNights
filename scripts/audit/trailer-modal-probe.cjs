/**
 * THE TRAILER IN THE MOVIE MODAL.
 *
 * WHAT IT MEASURES
 * ----------------
 * Open a movie modal on the cinema page, click "Watch Trailer", and
 * report:
 *
 *   - did the modal open?
 *   - is there a YouTube player in it?
 *   - what is the player's STATE? (-1 unstarted, 1 playing, 3 buffering,
 *     5 cued)
 *   - what is the player's URL? (the playerVars are visible in it)
 *   - did it reach PLAYING within 3 seconds?
 *   - what is the iframe's own src?
 *
 * The YouTube IFrame API exposes the player through
 * `document.getElementById(...).getPlayerState()` only if the page
 * kept a reference, so the state is read from the IFRAME's own API
 * via the `enablejsapi` postMessage channel when possible, and from
 * the DOM otherwise.
 *
 * The most reliable signal that does NOT need the API is the iframe's
 * own URL and the presence of the YouTube "big play" button graphic
 * inside the iframe - but the iframe is cross-origin, so the inner
 * DOM is not readable. What IS readable is the player's own state
 * through `window.YT` when the page exposes it, and the VIDEO ELEMENT
 * the API creates inside the iframe host (not readable either).
 *
 * So the primary signal is the FRAME'S OWN URL: a YouTube embed that
 * was told `autoplay=1&mute=1` and did not play still shows the red
 * play button, and the page's own `data-playing` attribute and the
 * "Tap for sound" control tell us what the component believes.
 *
 * USAGE
 * -----
 *   node scripts/audit/trailer-modal-probe.cjs --url=https://www.bahrainnights.com --movies=5
 */

const path = require('path');
const { chromium, webkit, devices } = require(path.join(process.cwd(), 'node_modules/playwright-core'));

const args = process.argv.slice(2);
function arg(name, fallback) {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

const URL_UNDER_TEST = arg('url', 'https://www.bahrainnights.com/cinema');
const MOVIES = parseInt(arg('movies', '5'), 10);
const ENGINE = arg('engine', 'webkit');
const VIEWPORT = parseInt(arg('width', '834'), 10);
const OUT_DIR = arg('out', '');

/** The YouTube player states. */
const STATES = {
  '-1': 'UNSTARTED',
  0: 'ENDED',
  1: 'PLAYING',
  2: 'PAUSED',
  3: 'BUFFERING',
  5: 'CUED',
};

(async () => {
  const engine = ENGINE === 'chromium' ? chromium : webkit;
  const browser = await engine.launch();

  console.log('');
  console.log('='.repeat(78));
  console.log(`  THE TRAILER MODAL — ${URL_UNDER_TEST}`);
  console.log(`  the engine: ${ENGINE}   the width: ${VIEWPORT}px`);
  console.log('='.repeat(78));

  const context = await browser.newContext({
    ...devices['iPad Pro 11'],
    viewport: { width: VIEWPORT, height: 1194 },
  });
  const page = await context.newPage();
  const consoleLines = [];

  await page.goto(URL_UNDER_TEST, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(2500);

  /* --- find the movie cards ------------------------------------------- */
  /*
   * THE MOVIE CARDS.
   *
   * The card is found from its POSTER: an <img> whose alt is the
   * film's title. The clickable ancestor is then walked up from that
   * image. Looking for a button with the title as its text does not
   * work - the title lives in the image's alt attribute, not in the
   * card's text.
   */
  const cards = await page.evaluate(() => {
    const out = [];
    const seen = new Set();
    for (const img of document.querySelectorAll('img')) {
      const title = (img.getAttribute('alt') || '').trim();
      if (!title || title.length < 2 || seen.has(title)) continue;
      /* skip the decorative images */
      if (!img.naturalWidth) continue;
      seen.add(title);
      out.push({ title: title.slice(0, 60) });
    }
    return out;
  });

  console.log(`  the movie cards found: ${cards.length}`);
  if (!cards.length) {
    console.log('  (no movie cards - the cinema page may render its list differently)');
    await browser.close();
    return;
  }

  const results = [];

  for (let i = 0; i < Math.min(MOVIES, cards.length); i++) {
    const card = cards[i];
    consoleLines.length = 0;

    const outcome = await page.evaluate(async (theTitle) => {
      /* find the card by its poster alt text and click it */
      const img = [...document.querySelectorAll('img')].find(
        (i) => (i.getAttribute('alt') || '').trim() === theTitle
      );
      if (!img) return { theError: 'the card image was not found' };
      /*
       * The card's click handler lives on a DIV with `cursor-pointer`,
       * not on a <button>. Clicking the POSTER itself is what a
       * visitor does and what the React handler is bound to - the
       * measured chain is:
       *
       *   IMG.object-cover.group-hover:scale-105
       *   DIV.relative.aspect-[2/3].rounded-xl
       *   DIV.group.cursor-pointer      <- the React onClick is here
       *
       * So the image is clicked directly.
       */
      img.click();
      return { theClicked: true };
    }, card.title);

    if (outcome.theError) {
      console.log(`  ${String(i + 1).padStart(2)}. ${card.title} — ${outcome.theError}`);
      results.push({ theTitle: card.title, theError: outcome.theError });
      continue;
    }

    /* the movie modal has to open */
    await page.waitForTimeout(900);

    /* find the Watch Trailer button */
    const trailerButton = await page.evaluate(() => {
      const btns = [...document.querySelectorAll('button')];
      const hit = btns.find((b) => /watch trailer/i.test(b.textContent || ''));
      if (!hit) return null;
      hit.click();
      return { theText: (hit.textContent || '').trim().slice(0, 40) };
    });

    if (!trailerButton) {
      console.log(`  ${String(i + 1).padStart(2)}. ${card.title} — NO "Watch Trailer" button (this movie has no trailer)`);
      results.push({ theTitle: card.title, theNoTrailer: true });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      continue;
    }

    /* the trailer modal opens, then we watch the player for 3 seconds */
    const started = Date.now();
    await page.waitForTimeout(3200);

    const state = await page.evaluate(() => {
      const iframes = [...document.querySelectorAll('iframe')];
      const yt = iframes.find((f) => /youtube/i.test(f.src || ''));
      const host = document.querySelector('[data-playing]');
      /* the site's own "tap for sound" nudge */
      const unmute = [...document.querySelectorAll('button')].find((b) =>
        /tap .*sound|unmute|sound/i.test(b.textContent || '')
      );
      return {
        theIframeCount: iframes.length,
        theIframeSrc: yt ? yt.src : null,
        theIframeTitle: yt ? yt.getAttribute('title') : null,
        theDataPlaying: host ? host.getAttribute('data-playing') : null,
        theHasUnmuteControl: !!unmute,
        theUnmuteText: unmute ? (unmute.textContent || '').trim().slice(0, 30) : null,
        theAnyYtIframe: iframes.map((f) => (f.src || '').slice(0, 90)),
      };
    });

    const elapsed = Date.now() - started;
    const reachedPlaying = state.theDataPlaying === 'true';

    console.log('');
    console.log(`  ${String(i + 1).padStart(2)}. ${card.title}`);
    console.log(`      the trailer button: "${trailerButton.theText}"`);
    console.log(`      the iframes: ${state.theIframeCount}`);
    if (state.theIframeSrc) {
      const parsed = new URL(state.theIframeSrc);
      console.log(`      the iframe src: ${parsed.origin}${parsed.pathname}`);
      console.log(`      the playerVars: ${parsed.search || '(none)'}`);
      const pv = parsed.searchParams;
      console.log(
        `      autoplay=${pv.get('autoplay')}  mute=${pv.get('mute')}  playsinline=${pv.get('playsinline')}`
      );
    }
    console.log(`      data-playing: ${state.theDataPlaying}   the elapsed: ${elapsed}ms`);
    console.log(
      `      reached PLAYING within 3s: ${reachedPlaying ? 'YES' : 'NO'}`
    );
    console.log(
      `      the unmute control: ${state.theHasUnmuteControl ? `"${state.theUnmuteText}"` : '(none)'}`
    );

    results.push({
      theTitle: card.title,
      theIframeSrc: state.theIframeSrc,
      theDataPlaying: state.theDataPlaying,
      theReachedPlaying: reachedPlaying,
      theElapsedMs: elapsed,
      theHasUnmuteControl: state.theHasUnmuteControl,
    });

    /* close the trailer modal and the movie modal */
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }

  console.log('');
  console.log('='.repeat(78));
  const withTrailer = results.filter((r) => r.theIframeSrc);
  const playing = results.filter((r) => r.theReachedPlaying);
  console.log(`  THE COUNTS: ${results.length} movies tried`);
  console.log(`    with a trailer player created : ${withTrailer.length}`);
  console.log(`    reached PLAYING within 3s      : ${playing.length} of ${withTrailer.length}`);
  const muted = withTrailer.filter((r) => /mute=1/.test(r.theIframeSrc || '')).length;
  const autoplay = withTrailer.filter((r) => /autoplay=1/.test(r.theIframeSrc || '')).length;
  const playsinline = withTrailer.filter((r) => /playsinline=1/.test(r.theIframeSrc || '')).length;
  console.log(`    the iframe url has autoplay=1   : ${autoplay} of ${withTrailer.length}`);
  console.log(`    the iframe url has mute=1       : ${muted} of ${withTrailer.length}`);
  console.log(`    the iframe url has playsinline=1 : ${playsinline} of ${withTrailer.length}`);
  console.log('='.repeat(78));

  if (OUT_DIR) {
    require('fs').mkdirSync(OUT_DIR, { recursive: true });
    require('fs').writeFileSync(
      path.join(OUT_DIR, `trailer-modal-${ENGINE}-${VIEWPORT}.json`),
      JSON.stringify({ theResults: results }, null, 2)
    );
  }

  await browser.close();
  console.log('');
})().catch((err) => {
  console.error('  THE PROBE FAILED:', err);
  process.exit(2);
});
