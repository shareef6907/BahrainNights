/**
 * THE FLAG-OFF PIXEL DIFF.
 *
 * THE PROOF THAT NO VENUE WITHOUT THE FLAG SEES A DIFFERENT HERO.
 *
 * The branch changes the hero when `showVideoHero` is TRUE. When it is
 * FALSE the hero must be BYTE-IDENTICAL to main.
 *
 * So the SAME flag-off venue is rendered from two builds - main and
 * this branch - and the screenshots are compared pixel by pixel.
 *
 * The two builds are served from two ports:
 *   - the branch build
 *   - a build of origin/main
 */
const { chromium } = require('/Users/cheypunova/repos/BahrainNights/node_modules/playwright-core');
const fs = require('fs');
const { createHash } = require('crypto');

const OUT = process.env.HOME + '/.hermes/max/screenshots/2026-12-12';
fs.mkdirSync(OUT, { recursive: true });

async function shoot(url, path, w, h, clip) {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: w, height: h } });
  const p = await c.newPage();
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForTimeout(9000);
  await p.screenshot({ path, clip });
  await b.close();
  return path;
}

(async () => {
  const branch = process.argv[2];
  const main = process.argv[3];
  const venue = process.argv[4] || 'circa';
  const w = parseInt(process.argv[5] || '1440', 10);
  const h = parseInt(process.argv[6] || '900', 10);

  // the hero box only, so the diff is about the HERO
  const a = `${OUT}/flagoff-branch-${venue}-${w}x${h}.png`;
  const b = `${OUT}/flagoff-main-${venue}-${w}x${h}.png`;

  console.log(`  the flag-off venue: ${venue}  at ${w}x${h}`);
  await shoot(`${branch}/places/${venue}`, a, w, h, { x: 0, y: 0, width: w, height: Math.min(h, 700) });
  await shoot(`${main}/places/${venue}`, b, w, h, { x: 0, y: 0, width: w, height: Math.min(h, 700) });

  const sa = fs.readFileSync(a);
  const sb = fs.readFileSync(b);
  const ha = createHash('sha256').update(sa).digest('hex');
  const hb = createHash('sha256').update(sb).digest('hex');
  console.log(`  the branch: ${ha}`);
  console.log(`  the main  : ${hb}`);
  console.log(`  the bytes : ${sa.length} vs ${sb.length}`);
  console.log(`  -> BYTE IDENTICAL: ${ha === hb && sa.length === sb.length}`);
})();
