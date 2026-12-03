/**
 * VERIFY the published Bahrain Calendar rows in the live database.
 * Reads back what the scraper wrote and checks the dates against the raw
 * audit-trail strings stored on the row itself.
 */
require('dotenv').config({ path: '/Users/shareefali/clawd/BahrainNights/.env.local' });
const { createClient } = require('@supabase/supabase-js');
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  db: { schema: 'public' }, auth: { persistSession: false },
});

const BAHRAIN_TZ = 'Asia/Bahrain';

function icsToBahrain(stamp) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/.exec(String(stamp).trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const dt = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s));
  if (Number.isNaN(dt.getTime())) return null;
  return {
    date: new Intl.DateTimeFormat('en-CA', { timeZone: BAHRAIN_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(dt),
    time: new Intl.DateTimeFormat('en-GB', { timeZone: BAHRAIN_TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(dt),
  };
}

(async () => {
  const { data, error } = await supabase
    .from('events')
    .select('id,title,slug,date,time,start_date,end_date,start_time,end_time,starts_at,end_at,raw_date_text,raw_time_text,raw_end_date_text,raw_end_time_text,source_name,source_url,source_event_id,venue_name,is_active,is_hidden,featured_image')
    .eq('source_name', 'bahrain_calendar')
    .order('start_date', { ascending: true });
  if (error) { console.error('ERR', error.message); process.exit(1); }

  console.log(`rows with source_name=bahrain_calendar: ${data.length}\n`);

  let ok = 0, bad = 0;
  for (const r of data) {
    const raw = String(r.raw_date_text || '');
    const isIcs = /^\d{8}T\d{6}Z$/.test(raw);
    let matches;
    if (isIcs) {
      const s = icsToBahrain(raw);
      const e = r.raw_end_date_text ? icsToBahrain(r.raw_end_date_text) : null;
      matches = s && r.start_date === s.date && (!e || r.end_date === e.date);
    } else {
      // Listing-backed (hub page): raw_date_text is "Dec 01 2026 - Dec 30 2026"
      const parts = raw.split(' - ');
      const toIso = (t) => {
        const [mon, d, y] = t.trim().split(/\s+/);
        const M = { jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12 };
        const mm = M[mon.toLowerCase().slice(0,3)];
        return mm ? `${y}-${String(mm).padStart(2,'0')}-${String(d).padStart(2,'0')}` : null;
      };
      const s = toIso(parts[0]);
      const e = parts[1] ? toIso(parts[1]) : s;
      matches = s === r.start_date && e === r.end_date;
    }
    if (matches) ok++; else { bad++; console.log('  MISMATCH:', r.title, '| raw:', raw, '| stored:', r.start_date, '→', r.end_date); }
  }
  console.log(`date parity re-derived from the stored raw text: ${ok} match, ${bad} mismatch`);

  console.log('\n--- every row ---');
  for (const r of data) {
    console.log(
      `${(r.start_date || '?').padEnd(11)} → ${(r.end_date || '?').padEnd(11)} ` +
      `${(r.start_time || '—').padEnd(6)} raw=${String(r.raw_date_text).slice(0, 22).padEnd(24)} ${String(r.title).slice(0, 42)}`
    );
  }
})();
