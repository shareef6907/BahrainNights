/**
 * THE HEADER VIDEO ON A TABLET.
 *
 * WHAT IT MEASURES
 * ----------------
 * The homepage hero video, on a real iPad viewport, in WebKit (the
 * engine Safari uses). Ten loads, and for each one:
 *
 *   - is there a <video> on the page at all?
 *   - does it have a source attached? (a <video> with no <source> is
 *     a video that was never requested)
 *   - is it paused?
 *   - has its currentTime moved?
 *   - what are its real DOM attributes? (muted, playsinline,
 *     autoplay, loop, preload)
 *
 * The point of the attribute dump is that `muted` as a React prop and
 * `muted` as a DOM attribute are not the same thing, and only the
 * latter survives iOS Safari's autoplay policy.
 *
 * USAGE
 * -----
 *   node scripts/audit/hero-video-probe.cjs --url=https://www.bahrainnights.com --loads=10
 *   node scripts/audit/hero-video-probe.cjs --url=http://localhost:3000 --device="iPad Pro 11"
 */

const fs = require('fs');
const path = require('path');
const { chromium, webkit, devices } = require(path.join(process.cwd(), 'node_modules/playwright-core'));

/* ------------------------------------------------------------------ */
/* the arguments                                                       */
/* ------------------------------------------------------------------ */
const args = process.argv.slice(2);
function arg(name, fallback) {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

const URL_UNDER_TEST = arg('url', 'https://www.bahrainnights.com');
const LOADS = parseInt(arg('loads', '10'), 10);
const ENGINE = arg('engine', 'webkit');
const ONLY_DEVICE = arg('device', '');
const WAIT_MS = parseInt(arg('wait', '3500'), 10);
const OUT_DIR = arg('out', '');

/* ------------------------------------------------------------------ */
/* the devices                                                        */
/* ------------------------------------------------------------------ */
/*
 * THE DEVICE PROFILES.
 *
 * PLAYWRIGHT 1.61 HAS NO "iPad (gen 10)".
 *
 * The iPad generations it ships are gen 5, gen 6, gen 7, gen 11, Mini
 * and Pro 11. The brief asked for "iPad Pro 11 and iPad 10th gen", so
 * the second profile is "iPad (gen 11)" - the closest available, and
 * the same 820x1180 class of viewport. It is named here so the report
 * does not claim a gen 10 that was never run.
 */
const DEVICE_LIST = [
  { name: 'iPad Pro 11', device: 'iPad Pro 11' },
  { name: 'iPad (gen 11)', device: 'iPad (gen 11)' },
  { name: 'iPhone 15', device: 'iPhone 15' },
];

const chosen = ONLY_DEVICE
  ? DEVICE_LIST.filter((d) => d.name === ONLY_DEVICE || d.device === ONLY_DEVICE)
  : DEVICE_LIST;

if (!chosen.length) {
  console.error(`  the device "${ONLY_DEVICE}" is not one of: ${DEVICE_LIST.map((d) => d.name).join(', ')}`);
  process.exit(2);
}

/* ------------------------------------------------------------------ */
/* the measurement                                                     */
/* ------------------------------------------------------------------ */

/**
 * Read the state of the hero's <video> from the page.
 *
 * Everything is read from the LIVE DOM - the real attributes, the real
 * currentTime - so a React prop that never reached the DOM shows up
 * here as absent.
 */
function readVideoState() {
  const videos = [...document.querySelectorAll('video')];
  const v = videos[0];
  if (!v) {
    return { theVideoFound: false, theVideoCount: videos.length };
  }
  const sources = [...v.querySelectorAll('source')].map((s) => ({
    src: s.getAttribute('src'),
    type: s.getAttribute('type'),
  }));
  return {
    theVideoFound: true,
    theVideoCount: videos.length,
    thePaused: v.paused,
    theCurrentTime: Number(v.currentTime.toFixed(3)),
    theReadyState: v.readyState,
    theNetworkState: v.networkState,
    theDuration: Number.isFinite(v.duration) ? Number(v.duration.toFixed(2)) : null,
    /* the REAL DOM attributes - not the React props */
    theAttrMuted: v.muted,
    theAttrDefaultMuted: v.defaultMuted,
    theAttrHasMutedAttribute: v.hasAttribute('muted'),
    theAttrHasPlaysInline: v.hasAttribute('playsinline'),
    theAttrHasAutoPlay: v.hasAttribute('autoplay'),
    theAttrHasLoop: v.hasAttribute('loop'),
    theAttrPreload: v.getAttribute('preload'),
    theAttrPoster: v.getAttribute('poster'),
    theSrcAttribute: v.getAttribute('src'),
    theSources: sources,
    theHasASource: sources.length > 0 || !!v.getAttribute('src'),
  };
}

/* ------------------------------------------------------------------ */
/* the run                                                             */
/* ------------------------------------------------------------------ */
(async () => {
  const engine = ENGINE === 'chromium' ? chromium : webkit;
  const browser = await engine.launch();

  console.log('');
  console.log('='.repeat(78));
  console.log(`  THE HEADER VIDEO — ${URL_UNDER_TEST}`);
  console.log(`  the engine: ${ENGINE}`);
  console.log(`  the loads per device: ${LOADS}`);
  console.log('='.repeat(78));

  for (const d of chosen) {
    const profile = devices[d.device];
    console.log('');
    console.log('-'.repeat(78));
    console.log(`  ${d.name}  ${profile.viewport.width}x${profile.viewport.height}  ${profile.isMobile ? 'mobile' : 'desktop'}  touch=${profile.hasTouch}`);
    console.log('-'.repeat(78));

    const rows = [];
    for (let i = 1; i <= LOADS; i++) {
      const context = await browser.newContext({
        ...profile,
        // The page must be allowed to autoplay at all, or the browser
        // refuses even a muted, in-viewport video.
        reducedMotion: 'no-preference',
      });
      const page = await context.newPage();
      const consoleErrors = [];
      page.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 120));
      });

      let state = null;
      let navigation = null;
      try {
        const response = await page.goto(URL_UNDER_TEST, {
          waitUntil: 'domcontentloaded',
          timeout: 45000,
        });
        navigation = response ? response.status() : null;
        /*
         * WAIT FOR THE CLIENT TO HYDRATE.
         *
         * The <video> is rendered by a client component, so at
         * domcontentloaded it is not in the DOM yet. Reading the state
         * there measures the SERVER render, not the page the visitor
         * sees - and it reports "no <video> on the page" for a page
         * that has one.
         */
        await page
          .waitForSelector('video', { timeout: 20000 })
          .catch(() => {
            /* recorded as "no <video>" below */
          });
        await page.waitForTimeout(WAIT_MS);
        state = await page.evaluate(readVideoState);
      } catch (err) {
        state = { theError: String(err.message).slice(0, 160) };
      }

      const playing =
        state &&
        state.theVideoFound &&
        state.thePaused === false &&
        state.theCurrentTime > 0;

      rows.push({ theLoad: i, theStatus: navigation, theState: state, thePlaying: !!playing, theConsoleErrors: consoleErrors });

      const tag = playing ? 'PLAYING' : 'NOT PLAYING';
      console.log(
        `  load ${String(i).padStart(2)}  HTTP ${navigation}  ${tag.padEnd(12)}` +
          (state && state.theVideoFound
            ? `  paused=${state.thePaused}  t=${state.theCurrentTime}s  readyState=${state.theReadyState}` +
              `  muted(attr)=${state.theAttrHasMutedAttribute}  muted(prop)=${state.theAttrMuted}` +
              `  playsinline=${state.theAttrHasPlaysInline}  autoplay=${state.theAttrHasAutoPlay}` +
              `  preload=${state.theAttrPreload}  sources=${state.theSources.length}`
            : `  ${state && state.theError ? state.theError : 'no <video> on the page'}`)
      );

      await context.close();
    }

    const playingCount = rows.filter((r) => r.thePlaying).length;
    const withVideo = rows.filter((r) => r.theState && r.theState.theVideoFound).length;
    const withSource = rows.filter((r) => r.theState && r.theState.theHasASource).length;
    const withMutedAttr = rows.filter((r) => r.theState && r.theState.theAttrHasMutedAttribute).length;
    const withPoster = rows.filter((r) => r.theState && r.theState.theAttrPoster).length;

    console.log('');
    console.log(`  THE COUNTS for ${d.name} over ${LOADS} loads:`);
    console.log(`    the <video> on the page     : ${withVideo} of ${LOADS}`);
    console.log(`    with a source attached      : ${withSource} of ${LOADS}`);
    console.log(`    with a muted ATTRIBUTE      : ${withMutedAttr} of ${LOADS}`);
    console.log(`    with a poster attribute     : ${withPoster} of ${LOADS}`);
    console.log(`    paused === false AND currentTime > 0 : ${playingCount} of ${LOADS}`);
    const errs = rows.flatMap((r) => r.theConsoleErrors);
    if (errs.length) {
      console.log(`    the console errors: ${errs.length}`);
      [...new Set(errs)].slice(0, 5).forEach((e) => console.log(`      ${e}`));
    }

    if (OUT_DIR) {
      fs.mkdirSync(OUT_DIR, { recursive: true });
      fs.writeFileSync(
        path.join(OUT_DIR, `hero-video-${d.device.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`),
        JSON.stringify({ theDevice: d.name, theRows: rows, thePlayingCount: playingCount, theLoads: LOADS }, null, 2)
      );
    }
  }

  await browser.close();
  console.log('');
})().catch((err) => {
  console.error('  THE PROBE FAILED:', err);
  process.exit(2);
});
