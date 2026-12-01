/**
 * THE ACTUAL RENDERED POSTER SIZE ON /events.
 *
 * The card image sits in a `relative aspect-video overflow-hidden`
 * container, with the Next.js <Image fill> inside it. So the RENDERED
 * size is the container's size, and the SOURCE size is whatever the
 * upstream image is.
 *
 * This measures both, at several viewport widths, on the LIVE page:
 *   - the container's box (the visual slot the poster occupies)
 *   - the <img> element's naturalWidth/naturalHeight (the source file)
 *   - the served image's actual byte size and its `src` (which tells us
 *     which optimised variant Next.js requested)
 *
 * Run: npx tsx scripts/audit/poster_sizes.ts [url]
 */
import { chromium } from 'playwright';
import { resolveBrowserPath } from './browser-path';

const URL = process.argv[2] || 'https://www.bahrainnights.com/events';

const VIEWPORTS = [
  { label: 'mobile  375x812', width: 375, height: 812 },
  { label: 'tablet  768x1024', width: 768, height: 1024 },
  { label: 'desktop 1280x900', width: 1280, height: 900 },
  { label: 'desktop 1536x900', width: 1536, height: 900 },
];

async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: resolveBrowserPath() });

  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    const page = await ctx.newPage();

    // Every image request the page makes, with its size.
    const requests: { url: string; status: number; type: string; length: number }[] = [];
    page.on('response', async (res) => {
      const url = res.url();
      const isImage = /\.(jpg|jpeg|png|webp|avif|gif)/i.test(url) || url.indexOf('/_next/image') !== -1;
      if (!isImage) return;
      let length = 0;
      try {
        const h = res.headers();
        length = Number(h['content-length'] || 0);
      } catch (e) {
        /* ignore */
      }
      requests.push({ url, status: res.status(), type: res.request().resourceType(), length });
    });

    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(4500);

    const data: any = await page.evaluate(`(() => {
      var out = [];
      var cards = document.querySelectorAll('[data-testid="event-card"]');
      for (var i = 0; i < cards.length; i++) {
        var card = cards[i];
        // The container that holds the poster.
        var holder = card.querySelector('.aspect-video');
        var img = holder ? holder.querySelector('img') : null;
        if (!holder) continue;
        var hr = holder.getBoundingClientRect();
        var ir = img ? img.getBoundingClientRect() : null;
        out.push({
          title: (card.querySelector('h3') || {}).textContent || '',
          holderW: Math.round(hr.width * 10) / 10,
          holderH: Math.round(hr.height * 10) / 10,
          imgW: ir ? Math.round(ir.width * 10) / 10 : null,
          imgH: ir ? Math.round(ir.height * 10) / 10 : null,
          currentSrc: img ? (img.currentSrc || img.src || '').slice(0, 150) : null,
          naturalW: img ? img.naturalWidth : null,
          naturalH: img ? img.naturalHeight : null,
          complete: img ? img.complete : null,
        });
      }
      return out;
    })()`);

    console.log('=========================================================');
    console.log(`  ${vp.label}`);
    console.log('=========================================================');

    const withPosters = data.filter((d: any) => d.naturalW);
    console.log(`  cards: ${data.length}   with a loaded poster: ${withPosters.length}`);
    console.log('');

    // The holder is the visual slot.
    const holders = new Map<string, number>();
    for (const d of data) {
      const k = `${d.holderW} x ${d.holderH}`;
      holders.set(k, (holders.get(k) || 0) + 1);
    }
    console.log('  THE RENDERED POSTER BOX (the container):');
    for (const [k, n] of [...holders.entries()].sort((a, b) => b[1] - a[1])) {
      const parts = k.split(' x ');
      const ratio = (Number(parts[0]) / Number(parts[1])).toFixed(4);
      console.log('    ' + String(n).padStart(3) + ' x  ' + k + '  (ratio ' + ratio + ')');
    }
    console.log('');

    // The SOURCE images.
    const srcs = new Map<string, number>();
    for (const d of withPosters) {
      const k = `${d.naturalW} x ${d.naturalH}`;
      srcs.set(k, (srcs.get(k) || 0) + 1);
    }
    console.log('  THE SOURCE IMAGE SIZE (naturalWidth x naturalHeight):');
    for (const [k, n] of [...srcs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
      console.log(`    ${String(n).padStart(3)} x  ${k}`);
    }
    console.log('');

    // Which optimised variant was requested.
    console.log('  THE FIRST 5 REQUESTED VARIANTS:');
    for (const r of requests.slice(0, 5)) {
      const m = r.url.match(/[?&]w=(\d+)[^ ]*/);
      console.log(`    w=${m ? m[1] : '(no w param)'}  ${r.status}  ${(r.length / 1024).toFixed(1)} KB  ${r.url.slice(0, 110)}`);
    }
    const widths = requests
      .map((r) => (r.url.match(/[?&]w=(\d+)/) || [])[1])
      .filter(Boolean) as string[];
    const uniq = [...new Set(widths)].sort((a, b) => Number(a) - Number(b));
    console.log('');
    console.log(`  every w= requested: ${uniq.join(', ')}`);
    const totalBytes = requests.reduce((s, r) => s + r.length, 0);
    console.log(`  image requests: ${requests.length}   total: ${(totalBytes / 1024).toFixed(1)} KB`);
    console.log('');

    await ctx.close();
  }

  await browser.close();
}

main();
