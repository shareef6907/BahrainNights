#!/usr/bin/env node
/**
 * THE LOCAL IMAGE GATE.
 *
 * A local image path is a promise: "/images/thing.jpg" must exist in
 * /public, or the browser gets a 404 where a picture should be.
 *
 * This repo shipped sixteen such promises that were never kept. They were
 * not hypothetical: every one of them answered 404 on production, and the
 * paths were in the client bundles, so they fired the moment a row without
 * artwork was rendered.
 *
 * Two of them were the wrong EXTENSION for an asset that did exist:
 *
 *   "/images/placeholder-venue.jpg"  ->  public/placeholder-venue.svg
 *   "/images/placeholder-logo.png"    ->  public/placeholder-logo.svg
 *
 * The rest had no file at all. Six of them were still 404 on production on
 * 6 December 2026, and one of them — /images/backdrop-placeholder.jpg —
 * was returned by the FROZEN cinema trailer code and was in the live
 * /international payload.
 *
 * This script fails the build when a source file references a local image
 * path that is not in the repo. It is the check that stops this class of
 * bug reaching production a second time.
 *
 * TWO MODES, AND WHY
 * ------------------
 * `--mode=diff`  (default) — judge only the lines the PR ADDS.
 *
 *   This is the mode CI runs, and it is the same model as
 *   scripts/content-check.sh: it greps the ADDED lines of the diff, not
 *   the whole tree.
 *
 *   The reason is not a detail. A PR branched from an older main carries
 *   the old state of the files it did not touch. On 6 December 2026
 *   PR #163 was opened from a base that predated PR #161, so its tree
 *   still had the four broken image paths in src/lib/tmdb.ts and
 *   src/lib/cinema/booking-links.ts — paths the PR itself never touched
 *   and never introduced. A whole-tree gate failed that PR for a defect
 *   it did not cause, which is exactly how a gate gets disabled.
 *
 *   The diff mode asks the only question that matters: does THIS PR
 *   introduce a local image path that does not resolve?
 *
 * `--mode=tree`  — judge the WHOLE tree, every path in it.
 *
 *   This is the mode that catches the inherited defects. It is what the
 *   repo runs for itself (and what found the sixteen in the first place),
 *   because a tree-wide defect is a real defect even if no single PR
 *   introduced it. But it must not be the CI gate for a PR, for the
 *   reason above.
 *
 * Usage:
 *   node scripts/check-local-images.mjs --mode=diff [--diff <file>]
 *   node scripts/check-local-images.mjs --mode=tree
 *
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

/** Does this local path resolve to a file that is actually in /public? */
function resolves(s) {
  const rel = s.trim().replace(/^\//, '').split('?')[0].split('#')[0];
  if (!rel) return false;
  if (rel.includes('..')) return false;
  return publicSet.has(rel.toLowerCase());
}

/**
 * Find local image paths in a block of code.
 *
 * Comments are stripped FIRST, so a path mentioned in PROSE is not a
 * promise. Only a path in CODE counts.
 */
function pathsIn(code, onFound) {
  // Block comments can span lines, so they are stripped from the WHOLE
  // block first. After that, each line can be judged on its own.
  const withoutBlocks = code.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

  withoutBlocks.split('\n').forEach((codeLine, i) => {
    // Strip the comment half of a line.
    const line = codeLine
      .replace(/\/\/.*$/, '')
      .replace(/^\s*\*.*$/, '');

    // Any quoted string that looks like a local image path.
    const re = /['"`]([^'"`\n]*?\/(?:[A-Za-z0-9_.\-]+\/)*[A-Za-z0-9_.\-]+\.(?:jpg|jpeg|png|webp|gif|svg|avif))['"`]/gi;
    let m;
    while ((m = re.exec(line)) !== null) {
      const raw = m[1];
      if (!isLocalPath(raw)) continue;
      // A path built at runtime from a variable is not a literal promise.
      if (raw.includes('${') || raw.includes('+')) continue;
      onFound(raw, i);
    }
  });
}

const argv = process.argv.slice(2);
const modeArg = argv.find((a) => a.startsWith('--mode='));
const MODE = modeArg ? modeArg.split('=')[1] : 'diff';
const diffArg = argv.find((a) => a.startsWith('--diff='));
const DIFF_FILE = diffArg ? diffArg.split('=')[1] : null;

const findings = [];

if (MODE === 'tree') {
  for (const file of sourceFiles()) {
    const src = fs.readFileSync(file, 'utf8');
    pathsIn(src, (raw, line) => {
      if (resolves(raw)) return;
      findings.push({
        file: path.relative(ROOT, file),
        line: line + 1,
        path: raw,
      });
    });
  }
} else if (MODE === 'diff') {
  // The added lines of the PR's diff. This is what the PR INTRODUCES.
  const diff = DIFF_FILE
    ? fs.readFileSync(DIFF_FILE, 'utf8')
    : fs.readFileSync(0, 'utf8');

  const added = diff
    .split('\n')
    .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
    .map((l) => l.slice(1))
    .join('\n');

  pathsIn(added, (raw, line) => {
    if (resolves(raw)) return;
    findings.push({
      file: 'the added lines of this diff',
      line: line + 1,
      path: raw,
    });
  });
} else {
  console.error(`unknown mode "${MODE}" — use --mode=diff or --mode=tree`);
  process.exit(2);
}

console.log('');
console.log(`Local image gate (mode: ${MODE}) — every local /public path must exist in the repo`);
console.log('='.repeat(72));
console.log(`  public files  : ${publicSet.size}`);
if (MODE === 'tree') {
  console.log(`  files scanned : ${sourceFiles().length}`);
} else {
  console.log('  judging       : the ADDED lines of the diff');
}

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
  console.log('');
}
console.log('Fix it by pointing at a file that exists in /public, or by routing');
console.log('the src through <SafeImage> / <PosterImage>, which render a branded');
console.log('placeholder instead of a broken image (src/components/common/SafeImage.tsx).');
console.log('');
process.exit(1);
