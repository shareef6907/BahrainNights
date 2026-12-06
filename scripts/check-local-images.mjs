#!/usr/bin/env node
/**
 * THE LOCAL IMAGE GATE.
 *
 * A local image path is a promise: "/images/thing.jpg" must exist in
 * /public, or the browser gets a 404 where a picture should be.
 *
 * This repo shipped sixteen such promises that were never kept. They were
 * not hypothetical: every one of them answered 404 on production, and
 * the paths were in the client bundles, so they fired the moment a row
 * without artwork was rendered.
 *
 * Two of them were the wrong EXTENSION for an asset that did exist:
 *
 *   "/images/placeholder-venue.jpg"  ->  public/placeholder-venue.svg
 *   "/images/placeholder-logo.png"    ->  public/placeholder-logo.svg
 *
 * The rest had no file at all.
 *
 * This script fails the build when a source file references a local
 * image path that is not in the repo. It is the check that stops this
 * class of bug reaching production a second time.
 *
 * Usage: node scripts/check-local-images.mjs
 * Exit:  0 = every local path resolves, 1 = at least one does not.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const SRC_DIR = path.join(ROOT, 'src');

const IMAGE_EXT = /\.(jpg|jpeg|png|webp|gif|svg|avif)$/i;
const SKIP_DIRS = new Set(['node_modules', '.git', '.next', 'verification']);

/** Every file under /public, relative and lowercased. */
function publicFiles() {
  const found = new Set();
  if (!fs.existsSync(PUBLIC_DIR)) return found;
  const walk = (dir, prefix) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), rel);
      else found.add(rel.toLowerCase());
    }
  };
  walk(PUBLIC_DIR, '');
  return found;
}

/** Every source file under /src. */
function sourceFiles() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|tsx|js|jsx|mjs)$/.test(e.name)) out.push(p);
    }
  };
  if (fs.existsSync(SRC_DIR)) walk(SRC_DIR);
  return out;
}

const publicSet = publicFiles();

/**
 * A local path is one that starts with "/" and is not a URL and not a
 * data URI. Those are the paths this browser will request from /public.
 */
function isLocalPath(s) {
  if (!s) return false;
  const t = s.trim();
  if (!t.startsWith('/')) return false;
  if (t.startsWith('//')) return false;
  if (t.startsWith('/api/')) return false;
  if (t.startsWith('/_next/')) return false;
  return true;
}

const findings = [];

for (const file of sourceFiles()) {
  const src = fs.readFileSync(file, 'utf8');
  const lines = src.split('\n');

  // Block comments can span lines, so they are stripped from the WHOLE
  // file first. After that, each line can be judged on its own: a path
  // that is still there is a path in CODE, which is a promise.
  const withoutBlocks = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

  lines.forEach((line, i) => {
    const codeLine = withoutBlocks.split('\n')[i] ?? '';

    // A path mentioned in a COMMENT is prose, not a promise. The gate only
    // judges code. Strip the comment half of a line.
    const code = codeLine
      .replace(/\/\/.*$/, '')
      .replace(/^\s*\*.*$/, '');

    // Any quoted string that looks like a local image path.
    const re = /['"`]([^'"`\n]*?\/(?:[A-Za-z0-9_.\-]+\/)*[A-Za-z0-9_.\-]+\.(?:jpg|jpeg|png|webp|gif|svg|avif))['"`]/gi;
    let m;
    while ((m = re.exec(code)) !== null) {
      const raw = m[1];
      if (!isLocalPath(raw)) continue;

      const rel = raw.replace(/^\//, '').split('?')[0].split('#')[0];
      if (!rel || rel.includes('..')) continue;

      if (publicSet.has(rel.toLowerCase())) continue;

      // A path built at runtime from a variable is not a literal promise.
      if (raw.includes('${') || raw.includes('+')) continue;

      findings.push({
        file: path.relative(ROOT, file),
        line: i + 1,
        path: raw,
        code: line.trim().slice(0, 160),
      });
    }
  });
}

console.log('');
console.log('Local image gate — every local /public path must exist in the repo');
console.log('='.repeat(72));
console.log(`  files scanned : ${sourceFiles().length}`);
console.log(`  public files  : ${publicSet.size}`);

if (findings.length === 0) {
  console.log('');
  console.log('RESULT: PASSED — every local image path resolves to a file in the repo.');
  console.log('');
  process.exit(0);
}

console.log('');
console.log(`RESULT: FAILED — ${findings.length} local image path(s) do not exist:`);
console.log('');
for (const f of findings) {
  console.log(`  ${f.file}:${f.line}`);
  console.log(`    path: ${f.path}`);
  console.log(`    ${f.code}`);
  console.log('');
}
console.log('Fix it by pointing at a file that exists in /public, or by routing');
console.log('the src through <SafeImage> / <PosterImage>, which render a branded');
console.log('placeholder instead of a broken image (src/components/common/SafeImage.tsx).');
console.log('');
process.exit(1);
