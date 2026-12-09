/**
 * POSTER AUDIT — every movie row, every poster URL.
 *
 * Layer 1 of the "no movie ever renders without a poster" fix.
 *
 * For each row in `movies`:
 *   - poster_url null / empty / a known-placeholder  -> BROKEN (no source at all)
 *   - poster_url HEAD returns non-200               -> BROKEN (dead link)
 *   - poster_url HEAD returns 200 but no image type -> BROKEN (not an image)
 *   - otherwise                                      -> OK
 *
 * Run: npx tsx scripts/audit/poster-audit.ts [--json out.json]
 * Needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in the env.
 */
import { createClient } from '@supabase/supabase-js';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
  process.exit(2);
}
const db = createClient(URL, KEY, { auth: { persistSession: false } });

const PLACEHOLDERISH = /placeholder|placeholder\.jpg$/i;

type Row = { id: string; title: string; slug: string; poster_url: string | null; backdrop_url: string | null; is_now_showing: boolean | null };

async function headStatus(u: string): Promise<{ status: number; type: string | null }> {
  try {
    const r = await fetch(u, { method: 'HEAD', redirect: 'follow' });
    return { status: r.status, type: r.headers.get('content-type') };
  } catch (e) {
    return { status: 0, type: null };
  }
}

async function main() {
  const { data, error } = await db
    .from('movies')
    .select('id, title, slug, poster_url, backdrop_url, is_now_showing')
    .order('title');
  if (error) throw error;
  const rows = (data || []) as Row[];

  const broken: any[] = [];
  const ok: string[] = [];

  // HEAD-check the candidate URLs concurrently (10 at a time) — one bad host
  // must not serialise the whole audit.
  const candidates = rows
    .map((r) => ({ r, p: (r.poster_url || '').trim() }))
    .filter(({ p }) => p && !PLACEHOLDERISH.test(p) && /^https?:\/\//i.test(p));

  const CONCURRENCY = 10;
  for (let i = 0; i < candidates.length; i += CONCURRENCY) {
    const slice = candidates.slice(i, i + CONCURRENCY);
    const results = await Promise.all(slice.map(async ({ r, p }) => {
      const { status, type } = await headStatus(p);
      return { r, status, type };
    }));
    for (const { r, status, type } of results) {
      if (status !== 200) broken.push({ ...r, reason: `http-${status}` });
      else if (type && !type.startsWith('image/')) broken.push({ ...r, reason: `not-an-image:${type}` });
      else ok.push(r.title);
    }
    process.stdout.write(`\r  checked ${Math.min(i + CONCURRENCY, candidates.length)}/${candidates.length}`);
  }
  process.stdout.write('\n');

  // Rows with no URL at all.
  for (const r of rows) {
    const p = (r.poster_url || '').trim();
    if (!p) broken.push({ ...r, reason: 'null-or-empty' });
    else if (PLACEHOLDERISH.test(p)) broken.push({ ...r, reason: 'placeholder-url' });
    else if (!/^https?:\/\//i.test(p)) broken.push({ ...r, reason: 'not-absolute-url' });
  }

  const nowShowing = rows.filter((r) => r.is_now_showing);
  const brokenNowShowing = broken.filter((b) => b.is_now_showing);

  console.log('=== POSTER AUDIT ===');
  console.log(`total movie rows      : ${rows.length}`);
  console.log(`now-showing rows      : ${nowShowing.length}`);
  console.log(`urls HEAD-checked     : ${candidates.length}`);
  console.log(`OK                    : ${ok.length}`);
  console.log(`BROKEN                : ${broken.length}`);
  console.log(`BROKEN (now showing)  : ${brokenNowShowing.length}`);
  console.log('');
  if (broken.length) {
    console.log('--- broken rows ---');
    for (const b of broken) {
      console.log(`${b.reason.padEnd(22)} | ${String(b.title).slice(0, 40).padEnd(40)} | ${b.poster_url ?? '(null)'}`);
    }
  }

  const jsonIdx = process.argv.indexOf('--json');
  if (jsonIdx > -1 && process.argv[jsonIdx + 1]) {
    require('fs').writeFileSync(process.argv[jsonIdx + 1], JSON.stringify({ total: rows.length, ok: ok.length, broken }, null, 2));
    console.log(`\nwrote ${process.argv[jsonIdx + 1]}`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
