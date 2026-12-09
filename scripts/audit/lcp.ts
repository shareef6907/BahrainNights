/**
 * MOBILE LCP — the same measurement, every time.
 *
 * Lighthouse mobile defaults, applied through CDP so the number is
 * reproducible:
 *   - viewport 390x844, deviceScaleFactor 2 (mobile)
 *   - CPU throttled 4x
 *   - network: Slow 4G (1.6 Mbps down, 750 Kbps up, 150 ms RTT)
 *
 * LCP is read from the PerformanceObserver, and the page is left alone for a
 * settle window so the last candidate is recorded (a late swap can change LCP).
 *
 * Run: npx tsx scripts/audit/lcp.ts [url] [--json out.json]
 */
import { chromium } from 'playwright';
import { resolveBrowserPath } from './browser-path';

const URL_ARG = process.argv[2]?.startsWith('--') ? 'https://www.bahrainnights.com/' : (process.argv[2] || 'https://www.bahrainnights.com/');
const JSON_IDX = process.argv.indexOf('--json');

export async function measureLcp(url: string, opts: { label?: string } = {}) {
  const browser = await chromium.launch({ headless: true, executablePath: resolveBrowserPath() });
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
    latency: 150,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  await page.goto(url, { waitUntil: 'load', timeout: 120000 }).catch(() => {});

  const result = await page.evaluate(async () => {
    const entries: any[] = [];
    const po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) entries.push({ t: e.startTime, url: (e as any).url || '', size: (e as any).size || 0, tag: (e as any).element?.tagName || '' });
    });
    try {
      po.observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {}
    // Give the page time to settle: a late image swap can change the LCP.
    await new Promise((r) => setTimeout(r, 6000));
    po.disconnect();
    const lcp = entries.length ? entries[entries.length - 1] : null;
    const fcp = (performance.getEntriesByName('first-contentful-paint')[0] as any)?.startTime ?? null;
    const nav = performance.getEntriesByType('navigation')[0] as any;
    const ttfb = nav ? nav.responseStart - nav.requestStart : null;
    const fcpTti: number | null = null;
    const transfer = performance.getEntriesByType('resource').reduce((a: number, r: any) => a + (r.transferSize || 0), 0);
    return {
      lcp: lcp?.t ?? null,
      lcpElement: lcp ? `${lcp.tag} ${lcp.url.slice(0, 90)}` : null,
      lcpCandidates: entries.length,
      fcp,
      ttfb,
      domContentLoaded: nav?.domContentLoadedEventEnd ?? null,
      transferKB: Math.round(transfer / 1024),
      resourceCount: performance.getEntriesByType('resource').length,
      fcpTti,
    };
  });

  await browser.close();
  return { url, label: opts.label || '', ...result };
}

async function main() {
  const r = await measureLcp(URL_ARG);
  console.log(`=== MOBILE LCP — ${r.url}`);
  console.log(`  LCP            : ${r.lcp !== null ? Math.round(r.lcp) : 'n/a'} ms`);
  console.log(`  LCP element    : ${r.lcpElement || 'n/a'}`);
  console.log(`  FCP            : ${r.fcp !== null ? Math.round(r.fcp) : 'n/a'} ms`);
  console.log(`  TTFB           : ${r.ttfb !== null ? Math.round(r.ttfb) : 'n/a'} ms`);
  console.log(`  DCL            : ${r.domContentLoaded !== null ? Math.round(r.domContentLoaded) : 'n/a'} ms`);
  console.log(`  transferred    : ${r.transferKB} KB across ${r.resourceCount} requests`);
  if (JSON_IDX > -1 && process.argv[JSON_IDX + 1]) {
    require('fs').writeFileSync(process.argv[JSON_IDX + 1], JSON.stringify(r, null, 2));
    console.log(`  wrote ${process.argv[JSON_IDX + 1]}`);
  }
}

if (process.argv[1] && process.argv[1].endsWith('lcp.ts')) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
