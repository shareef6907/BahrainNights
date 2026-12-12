/**
 * THE FLAG-OFF PIXEL DIFF, PROPERLY.
 *
 * The raw sha256 of two screenshots differs for reasons that have
 * nothing to do with the hero: the ad banner rotates, the clock
 * changes, the images load in a different order.
 *
 * So the HERO REGION is compared pixel by pixel, and the differing
 * pixels are COUNTED and REPORTED. If the hero is unchanged, the
 * count is zero.
 */
const { chromium } = require('/Users/cheypunova/repos/BahrainNights/node_modules/playwright-core');
const fs = require('fs');
const { PNG } = require('/Users/cheypunova/repos/BahrainNights/node_modules/pngjs');

const OUT = process.env.HOME + '/.hermes/max/screenshots/2026-12-12';
fs.mkdirSync(OUT, { recursive: true });

async function shootHero(url, path, w, h) {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: w, height: h } });
  const p = await c.newPage();
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForTimeout(9000);
  // the hero box only
  const box = await p.evaluate(() => {
    const hero = document.querySelector('section.relative > div.relative');
    if (!hero) return null;
    const r = hero.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
  });
  await p.screenshot({ path, clip: box });
  await b.close();
  return box;
}

(async () => {
  const branch = process.argv[2];
  const main = process.argv[3];
  const venue = process.argv[4] || 'circa';
  const w = parseInt(process.argv[5] || '1440', 10);
  const h = parseInt(process.argv[6] || '900', 10);

  const a = `${OUT}/diff-branch-${venue}-${w}x${h}.png`;
  const b = `${OUT}/diff-main-${venue}-${w}x${h}.png`;

  console.log(`  the flag-off venue: ${venue}  at ${w}x${h}`);
  const boxA = await shootHero(`${branch}/places/${venue}`, a, w, h);
  const boxB = await shootHero(`${main}/places/${venue}`, b, w, h);

  console.log(`  the branch's hero box: ${JSON.stringify(boxA)}`);
  console.log(`  the main's hero box  : ${JSON.stringify(boxB)}`);

  const pa = PNG.sync.read(fs.readFileSync(a));
  const pb = PNG.sync.read(fs.readFileSync(b));

  if (pa.width !== pb.width || pa.height !== pb.height) {
    console.log('  THE SIZES DIFFER - the hero box itself changed:');
    console.log(`     the branch: ${pa.width}x${pa.height}   the main: ${pb.width}x${pb.height}`);
    process.exit(0);
  }

  let differing = 0;
  let maxDelta = 0;
  for (let i = 0; i < pa.data.length; i += 4) {
    const dr = Math.abs(pa.data[i] - pb.data[i]);
    const dg = Math.abs(pa.data[i + 1] - pb.data[i + 1]);
    const db = Math.abs(pa.data[i + 2] - pb.data[i + 2]);
    const d = Math.max(dr, dg, db);
    if (d > 0) differing++;
    if (d > maxDelta) maxDelta = d;
  }
  const total = pa.width * pa.height;
  console.log(`  the pixels compared : ${total}`);
  console.log(`  the differing pixels: ${differing}`);
  console.log(`  the largest channel delta: ${maxDelta}`);
  console.log(`  -> THE FLAG-OFF HERO IS UNCHANGED: ${differing === 0}`);
})();
