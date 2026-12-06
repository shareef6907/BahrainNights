/**
 * BROKEN POSTER REPAIR — Layer 1 of the poster fix (3 Dec 2026).
 *
 * The audit (scripts/audit/poster-audit.ts) lists every movie row whose poster
 * is missing, a placeholder, or dead. This script REFETCHES the artwork from the
 * cinema source (Cineco + VOX), validates it, and writes it back.
 *
 * It only writes a URL that returns HTTP 200 with an `image/*` content type —
 * the same rule the sync's ingest guard now enforces — so a repair can never
 * make the table worse.
 *
 * Run: npx tsx scripts/audit/repair-broken-posters.ts [--dry]
 */
import { createClient } from '@supabase/supabase-js';
import { scrapeCineco } from '../scrape-cineco';
import { scrapeVOX } from '../scrape-vox';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
  process.exit(2);
}
const db = createClient(URL, KEY, { auth: { persistSession: false } });

const DRY = process.argv.includes('--dry');
const PLACEHOLDERISH = /placeholder/i;

/** Loose title normalisation: lowercase, strip punctuation and parentheticals. */
function norm(t: string): string {
  return t
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function isRealImage(u: string): Promise<boolean> {
  try {
    const r = await fetch(u, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(10_000) });
    if (r.status !== 200) return false;
    const ct = r.headers.get('content-type');
    return !!ct && ct.startsWith('image/');
  } catch {
    return false;
  }
}

async function main() {
  const { data, error } = await db
    .from('movies')
    .select('id, title, slug, poster_url, is_now_showing');
  if (error) throw error;
  const rows = data || [];

  // The rows to repair: null/placeholder poster, plus any row the audit
  // recorded as dead (http-404). Pass the audit's JSON to include those.
  const auditFile = process.argv.find((a) => a.endsWith('.json') && a !== '--json');
  let auditBroken: any[] = [];
  if (auditFile) {
    try {
      auditBroken = JSON.parse(require('fs').readFileSync(auditFile, 'utf8')).broken || [];
    } catch (e) {
      console.warn(`could not read ${auditFile}: ${(e as Error).message}`);
    }
  }
  const deadIds = new Set(auditBroken.map((b) => b.id));

  const broken = rows.filter((r: any) => {
    const p = (r.poster_url || '').trim();
    return !p || PLACEHOLDERISH.test(p) || deadIds.has(r.id);
  });

  console.log(`movie rows: ${rows.length}`);
  console.log(`rows with no usable poster (null/placeholder): ${broken.length}`);

  console.log('\n⏳ scraping Cineco…');
  const cineco = await scrapeCineco();
  console.log('⏳ scraping VOX…');
  const vox = await scrapeVOX();

  const sourcePosters = new Map<string, string>();
  for (const m of [...cineco.nowShowing, ...cineco.comingSoon]) {
    if (m.posterUrl && !PLACEHOLDERISH.test(m.posterUrl)) sourcePosters.set(norm(m.title), m.posterUrl);
  }
  for (const m of [...vox.nowShowing, ...vox.comingSoon]) {
    if (m.posterUrl && !PLACEHOLDERISH.test(m.posterUrl)) sourcePosters.set(norm(m.title), m.posterUrl);
  }
  console.log(`source posters harvested: ${sourcePosters.size}`);

  let repaired = 0;
  let notFound = 0;
  for (const r of broken as any[]) {
    const candidate = sourcePosters.get(norm(r.title));
    if (!candidate) {
      notFound++;
      continue;
    }
    if (!(await isRealImage(candidate))) {
      console.log(`  ✗ ${r.title}: source poster does not resolve — skipped`);
      notFound++;
      continue;
    }
    if (DRY) {
      console.log(`  → WOULD REPAIR "${r.title}" -> ${candidate}`);
      repaired++;
      continue;
    }
    const { error: upErr } = await db.from('movies').update({ poster_url: candidate }).eq('id', r.id);
    if (upErr) console.log(`  ✗ ${r.title}: update failed — ${upErr.message}`);
    else {
      console.log(`  ✓ repaired "${r.title}" -> ${candidate}`);
      repaired++;
    }
  }

  console.log(`\nrepaired: ${repaired}   not recoverable from the source: ${notFound}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
