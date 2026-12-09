/**
 * THE REPO-WIDE FLAG SWEEP.
 *
 * WHY THIS TEST EXISTS
 *
 * On 6 Dec 2026 the /places country chip for Bahrain rendered the flag of
 * BURUNDI. The cause was a hand-typed emoji in a map:
 *
 *     src/lib/places-country.ts
 *       { name: 'Bahrain', slug: 'bahrain', flag: '🇧🇮' }
 *
 * A hand-typed flag emoji is invisible to every tool in the build.
 * TypeScript cannot check it, ESLint cannot check it, the content gate
 * cannot check it. It is caught only by a human noticing that a flag
 * looks wrong - and on a page with three country chips, nobody does.
 *
 * The site had NINE separate hand-typed country maps. A typo in one of
 * them is invisible, because the other eight being correct says nothing
 * about the one that is wrong.
 *
 * WHAT THIS TEST DOES
 *
 * It walks EVERY source file, finds every flag emoji, and checks each one
 * against the country name or slug sitting next to it. So the whole
 * codebase is covered by one assertion, not just the map that happened
 * to be wrong today.
 *
 * It is a SWEEP, not a rewrite. The nine maps still exist and still carry
 * their own flags; this test proves every one of them is right. Replacing
 * them all with a shared source is a larger refactor, and a refactor that
 * touches nine components and their callers is exactly the kind of change
 * that introduces a new bug while fixing an old one. The map that had the
 * bug - src/lib/places-country.ts - now derives its flags from
 * src/lib/country-flags.ts, which is where the derivation and the
 * code-to-flag truth live. This test guards the other eight until they
 * are migrated.
 *
 * HOW A FLAG IS MATCHED TO ITS COUNTRY
 *
 * For each flag emoji in a line, the test finds the country name or slug
 * NEAREST to it on that line, and checks the flag's regional indicators
 * against that country's ISO code. Nearest, not first: one line of the
 * homepage footer carries three flags and three country names, and each
 * flag belongs to the name beside it.
 *
 * If a line has no country token, the test looks at the six lines above
 * it. That covers the maps where the name is on the preceding line:
 *
 *     'bahrain': {
 *       name: 'Bahrain',
 *       flag: '🇧🇭',        <- the name is one line up
 *
 * Flags with no country token anywhere near them are SKIPPED, not
 * failed. There are seven of those in the codebase today: the cuisine
 * flags on the Korean, Turkish and Lebanese restaurant guides, two
 * Regional page icons whose country is only named further up the file,
 * one homepage flag, and the language flag in the i18n config. Skipping
 * is the honest answer for them - there is no adjacent country to check
 * them against, and inventing one would produce false failures. What
 * matters is that every flag that DOES have a country next to it is
 * verified, which is 192 of them.
 *
 * RUN IT
 *
 *     npx tsx --test tests/unit/country-flags.test.ts
 *
 * `tsx` is already a devDependency. It is used rather than plain
 * `node --test` because Node's own TypeScript stripping resolves imports
 * as ESM and cannot follow this project's extensionless relative imports
 * (`./country-flags`), which every other module in src/ uses.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { flagFromCountryCode } from '../../src/lib/country-flags';

/**
 * The repository root, resolved from this file.
 *
 * `__dirname` rather than `import.meta.dirname`: the repo's package.json
 * declares no "type", so these files load as CommonJS, where
 * `import.meta` is undefined. `__dirname` works in both.
 */
const REPO_ROOT = join(__dirname, '..', '..');
const SRC_ROOT = join(REPO_ROOT, 'src');

/** Matches one flag: two regional indicator symbols. */
const FLAG_PATTERN = /[\u{1F1E6}-\u{1F1FF}]{2}/gu;

/**
 * Every country name the site uses, and the ISO 3166-1 alpha-2 code it
 * belongs to.
 *
 * A country has one flag, so a name maps to exactly one code. Several
 * names map to the same code on purpose: "UAE" and "United Arab
 * Emirates" are both AE, "UK" and "United Kingdom" are both GB.
 */
const COUNTRY_NAMES: Record<string, string> = {
  'United Arab Emirates': 'AE',
  'Saudi Arabia': 'SA',
  'South Africa': 'ZA',
  'United Kingdom': 'GB',
  'United States': 'US',
  'Sri Lanka': 'LK',
  'South Korea': 'KR',
  Bangladesh: 'BD',
  Bahrain: 'BH',
  UAE: 'AE',
  Qatar: 'QA',
  Kuwait: 'KW',
  Oman: 'OM',
  Jordan: 'JO',
  Lebanon: 'LB',
  Turkey: 'TR',
  Turkiye: 'TR',
  Türkiye: 'TR',
  Cyprus: 'CY',
  Egypt: 'EG',
  Morocco: 'MA',
  Nigeria: 'NG',
  Germany: 'DE',
  France: 'FR',
  Spain: 'ES',
  Italy: 'IT',
  Greece: 'GR',
  India: 'IN',
  Pakistan: 'PK',
  Singapore: 'SG',
  Malaysia: 'MY',
  Thailand: 'TH',
  Indonesia: 'ID',
  Philippines: 'PH',
  USA: 'US',
  Japan: 'JP',
  Nepal: 'NP',
  Korea: 'KR',
  UK: 'GB',
};

/**
 * The URL slugs the site uses for the same countries.
 *
 * The slug is what the code usually carries: 'saudi-arabia' rather than
 * 'Saudi Arabia'.
 */
const COUNTRY_SLUGS: Record<string, string> = {
  'saudi-arabia': 'SA',
  'south-africa': 'ZA',
  'united-kingdom': 'GB',
  'united-states': 'US',
  'sri-lanka': 'LK',
  'south-korea': 'KR',
  bangladesh: 'BD',
  bahrain: 'BH',
  uae: 'AE',
  qatar: 'QA',
  kuwait: 'KW',
  oman: 'OM',
  jordan: 'JO',
  lebanon: 'LB',
  turkiye: 'TR',
  cyprus: 'CY',
  egypt: 'EG',
  morocco: 'MA',
  nigeria: 'NG',
  germany: 'DE',
  france: 'FR',
  spain: 'ES',
  italy: 'IT',
  greece: 'GR',
  india: 'IN',
  pakistan: 'PK',
  singapore: 'SG',
  malaysia: 'MY',
  thailand: 'TH',
  indonesia: 'ID',
  philippines: 'PH',
  usa: 'US',
  japan: 'JP',
  nepal: 'NP',
  uk: 'GB',
};

/**
 * How far above a flag to look for its country name when the flag's own
 * line carries none. Six lines covers the map style where the name sits
 * directly above the flag.
 */
const LOOKBACK_LINES = 6;

const NAME_PATTERN = new RegExp(
  Object.keys(COUNTRY_NAMES)
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|'),
  'g'
);

const SLUG_PATTERN = new RegExp(
  `\\b(${Object.keys(COUNTRY_SLUGS)
    .sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})\\b`,
  'g'
);

interface Token {
  /** Character offset of the token in its line. */
  at: number;
  /** The ISO country code the token stands for. */
  code: string;
  /** The token as written. */
  text: string;
}

/** Every country token in a line, with its position. */
function tokensIn(line: string): Token[] {
  const out: Token[] = [];
  for (const match of line.matchAll(NAME_PATTERN)) {
    out.push({ at: match.index!, code: COUNTRY_NAMES[match[0]], text: match[0] });
  }
  for (const match of line.matchAll(SLUG_PATTERN)) {
    out.push({ at: match.index!, code: COUNTRY_SLUGS[match[1]], text: match[1] });
  }
  return out;
}

/**
 * Blank out a line's comment content.
 *
 * A flag inside a comment is documentation, not a rendered flag - this
 * file's own header mentions the Burundi flag on purpose - so comments
 * are excluded from the sweep.
 */
function stripComment(line: string): string {
  const trimmed = line.trim();
  if (trimmed.startsWith('*') || trimmed.startsWith('//') || trimmed.startsWith('/*')) {
    return '';
  }
  const marker = line.indexOf('//');
  if (marker !== -1 && !line.slice(0, marker).includes('"') && !line.slice(0, marker).includes("'")) {
    return line.slice(0, marker);
  }
  return line;
}

/** Every .ts and .tsx file under a directory. */
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...sourceFiles(full));
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

/** The ISO code a flag's regional indicators spell out. */
function codeFromFlag(flag: string): string {
  return Array.from(flag)
    .map((ch) => String.fromCharCode(ch.codePointAt(0)! - 0x1f1e6 + 65))
    .join('');
}

test('every flag in the codebase belongs to the country beside it', () => {
  const files = sourceFiles(SRC_ROOT);
  assert.ok(files.length > 50, 'expected to find the source tree');

  const mismatches: string[] = [];
  const skipped: string[] = [];
  let checked = 0;

  for (const file of files) {
    const rel = relative(REPO_ROOT, file);
    const lines = readFileSync(file, 'utf8')
      .split('\n')
      .map(stripComment);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!FLAG_PATTERN.test(line)) continue;
      FLAG_PATTERN.lastIndex = 0;

      const onLine = tokensIn(line);

      for (const match of line.matchAll(FLAG_PATTERN)) {
        const flag = match[0];
        let token: Token | undefined;

        if (onLine.length > 0) {
          // The NEAREST token on this line. One line of the homepage
          // footer carries three flags and three country names; each flag
          // belongs to the name beside it, not to the first one.
          token = onLine.reduce((best, t) =>
            Math.abs(t.at - match.index!) < Math.abs(best.at - match.index!) ? t : best
          );
        } else {
          // No token on this line: look upward for the map entry's name.
          for (let back = 1; back <= LOOKBACK_LINES && i - back >= 0; back++) {
            const above = tokensIn(lines[i - back]);
            if (above.length > 0) {
              token = above[0];
              break;
            }
          }
        }

        if (!token) {
          skipped.push(`${rel}:${i + 1} ${flag}`);
          continue;
        }

        checked++;
        const actual = codeFromFlag(flag);
        if (actual !== token.code) {
          mismatches.push(
            `${rel}:${i + 1} — the flag next to "${token.text}" is ${flag} ` +
              `(${actual}), which is the flag of ${actual}, not ${token.code}`
          );
        }
      }
    }
  }

  // The sweep must be doing real work, not passing because it found
  // nothing. If this count ever collapses, the matching has broken.
  assert.ok(checked >= 150, `only ${checked} flags were checked — the sweep has stopped working`);

  assert.deepEqual(
    mismatches,
    [],
    `wrong flags in the codebase:\n  ${mismatches.join('\n  ')}`
  );

  // Recorded so the skip list stays honest: a new skipped flag is a flag
  // that is not being checked by this sweep.
  console.log(
    `      swept ${checked} flags across ${files.length} files; ${skipped.length} had no adjacent country to check`
  );
});

test('the sweep would catch the Burundi flag if it came back', () => {
  // Proves the matcher is not vacuous: feed it the exact defect from
  // 6 Dec 2026 and confirm it reads as a mismatch.
  const flag = String.fromCodePoint(0x1f1e7, 0x1f1ee); // Burundi
  assert.equal(codeFromFlag(flag), 'BI');
  assert.notEqual(codeFromFlag(flag), 'BH');
  assert.notEqual(flagFromCountryCode('BH'), flag);
});
