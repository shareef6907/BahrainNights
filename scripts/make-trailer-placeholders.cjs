/**
 * Make the two placeholder JPGs that the FROZEN cinema trailer code
 * (src/lib/cinema/featured-trailers.ts) returns when a film has no artwork:
 *
 *   /images/movie-placeholder.jpg
 *   /images/backdrop-placeholder.jpg
 *
 * Both files are referenced by code I am NOT allowed to edit (Tier 1 frozen),
 * and both 404 on production today. So the files are created instead of the
 * code being touched.
 *
 * The artwork is the site's own house style: the same slate gradient, the
 * same yellow "BN" mark and the same caption as the branded placeholder
 * that <SafeImage> / <PosterImage> render in CSS. So a film with no artwork
 * looks the same whether it is rendered by SafeImage (CSS plate) or by the
 * frozen trailer code (this file).
 *
 * sharp is already a dependency of Next.js — no new dependency is added.
 */
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const OUT = path.join(process.cwd(), 'public', 'images');

const SLATE_TOP = '#0f172a';
const SLATE_MID = '#1e293b';
const SLATE_LOW = '#334155';
const AMBER = '#f59e0b';
const AMBER_DEEP = '#d97706';

/** The house "BN" badge, drawn as SVG (same shape SafeImage renders in CSS). */
function badgeSvg(size) {
  const r = size / 2;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${AMBER}"/>
        <stop offset="1" stop-color="${AMBER_DEEP}"/>
      </linearGradient>
    </defs>
    <rect width="${size}" height="${size}" rx="${size * 0.22}" fill="url(#g)"/>
    <text x="50%" y="50%" dy="0.36em" text-anchor="middle"
      font-family="Arial Black, Arial, Helvetica, sans-serif" font-weight="900"
      font-size="${size * 0.46}" fill="#0f172a">BN</text>
  </svg>`;
}

/**
 * The placeholder plate: a slate gradient, a film-strip motif, the BN badge
 * and a caption. Deliberately abstract — it is a plate for a film that has
 * no artwork, and it must not look like a picture of something else.
 */
function plateSvg(w, h, caption) {
  const badge = Math.round(Math.min(w, h) * 0.16);
  const bx = Math.round((w - badge) / 2);
  const by = Math.round(h * 0.34);
  const cx = w / 2;
  const cy = by + badge / 2;
  const stripY = Math.round(h * 0.20);
  const stripH = Math.round(h * 0.42);
  const hole = Math.max(8, Math.round(stripW(holeSizePlaceholder)));
  function stripW(v) { return v; }
  function holeSizePlaceholder() { return Math.min(w, h) * 0.05; }

  // film-strip sprocket holes down the left and right edges
  let holes = '';
  const step = Math.round(stripH / 7);
  for (let y = stripY + Math.round(step / 2); y < stripY + stripH; y += step) {
    holes += `<rect x="${Math.round(w * 0.07)}" y="${y}" width="${hole}" height="${Math.round(hole * 0.6)}" rx="2" fill="${SLATE_LOW}" opacity="0.65"/>`;
    holes += `<rect x="${Math.round(w - w * 0.07 - hole)}" y="${y}" width="${hole}" height="${Math.round(hole * 0.6)}" rx="2" fill="${SLATE_LOW}" opacity="0.65"/>`;
  }

  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="${SLATE_TOP}"/>
      <stop offset="0.55" stop-color="${SLATE_MID}"/>
      <stop offset="1" stop-color="${SLATE_TOP}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.42" r="0.55">
      <stop offset="0" stop-color="${SLATE_LOW}" stop-opacity="0.55"/>
      <stop offset="1" stop-color="${SLATE_TOP}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  <rect width="${w}" height="${h}" fill="url(#glow)"/>
  ${holes}
  <rect x="${Math.round(w * 0.14)}" y="${stripY}" width="${Math.round(w * 0.72)}" height="${stripH}" rx="10" fill="none" stroke="${SLATE_LOW}" stroke-width="2" opacity="0.5"/>
  <g transform="translate(${bx}, ${by})">${badgeSvg(badge)}</g>
  <text x="${cx}" y="${Math.round(h * 0.72)}" text-anchor="middle"
    font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${Math.round(Math.min(w, h) * 0.062)}"
    fill="#e2e8f0">${caption}</text>
  <text x="${cx}" y="${Math.round(h * 0.80)}" text-anchor="middle"
    font-family="Arial, Helvetica, sans-serif" font-weight="600" font-size="${Math.round(Math.min(w, h) * 0.036)}"
    fill="#64748b" letter-spacing="${Math.round(Math.min(w, h) * 0.012)}">BAHRAIN NIGHTS</text>
</svg>`;
}

(async () => {
  const targets = [
    { file: 'movie-placeholder.jpg', w: 400, h: 600, caption: 'No Poster' },
    { file: 'backdrop-placeholder.jpg', w: 1280, h: 720, caption: 'No Backdrop' },
  ];

  for (const t of targets) {
    const svg = plateSvg(t.w, t.h, t.caption);
    const out = path.join(OUT, t.file);
    await sharp(Buffer.from(svg)).jpeg({ quality: 82, mozjpeg: true }).toFile(out);
    const st = fs.statSync(out);
    console.log(`wrote ${out}  ${st.size} bytes  ${t.w}x${t.h}`);
  }

  // Prove the files are real JPEGs and readable back.
  for (const t of targets) {
    const out = path.join(OUT, t.file);
    const meta = await sharp(out).metadata();
    console.log(`verified ${t.file}: format=${meta.format} ${meta.width}x${meta.height}`);
  }
})().catch((e) => { console.error('ERROR ' + e.message); process.exit(1); });
