/**
 * THE LOCAL EVENTS FLAG TEST.
 *
 * WHY THIS TEST EXISTS
 * --------------------
 * The Bahrain flag belongs beside the "local events" headings, so a
 * visitor can see at a glance that the listing is Bahrain's and not the
 * Gulf's.
 *
 * Two things have to hold, and both have bitten this site before:
 *
 *   1. THE FLAG MUST BE BAHRAIN'S. On 6 Dec 2026 the /places country
 *      chip rendered the flag of BURUNDI, because the map held a
 *      hand-typed emoji: U+1F1E7 U+1F1EE is B + I, and Bahrain is
 *      B + H. A hand-typed emoji is invisible to every tool in the
 *      build.
 *
 *   2. THE FLAG MUST COME FROM THE MAP, NOT BE TYPED AT THE CALL
 *      SITE. A call site with its own emoji is a second place to be
 *      wrong. These headings must import COUNTRY_FLAGS.
 *
 * So this test asserts both: that the heading renders Bahrain's flag,
 * and that the flag is sourced from the shared registry.
 *
 * RUN IT
 *
 *     npx tsx --test tests/unit/local-events-flag.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { COUNTRY_FLAGS } from '../../src/lib/country-flags';

const ROOT = path.resolve(__dirname, '../..');

/** The flag of Bahrain: U+1F1E7 U+1F1ED, B + H. */
const BAHRAIN = String.fromCodePoint(0x1f1e7, 0x1f1ed);
/** The flag of Burundi: U+1F1E7 U+1F1EE, B + I. The bug this site shipped. */
const BURUNDI = String.fromCodePoint(0x1f1e7, 0x1f1ee);

/**
 * The headings that name a LOCAL EVENTS section, and the file each is
 * in.
 */
const LOCAL_EVENT_HEADINGS: Array<{ file: string; label: string }> = [
  {
    file: 'src/components/home/HomePageClient.tsx',
    label: 'the homepage "Upcoming Local Events" heading',
  },
  {
    file: 'src/app/things-to-do-in-bahrain/page.tsx',
    label: 'the /things-to-do-in-bahrain "Upcoming Events in Bahrain" heading',
  },
];

test('the shared registry holds the flag of Bahrain, not the flag of Burundi', () => {
  assert.equal(COUNTRY_FLAGS.BH, BAHRAIN);
  assert.notEqual(COUNTRY_FLAGS.BH, BURUNDI);
});

test('every local events heading renders the flag of Bahrain', () => {
  for (const { file, label } of LOCAL_EVENT_HEADINGS) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');

    // The heading must reference the shared registry.
    assert.match(
      src,
      /COUNTRY_FLAGS\.BH/,
      `${label} does not use COUNTRY_FLAGS.BH`
    );

    // And it must not type the flag out at the call site. A literal
    // emoji there is a second place for the bug to come back.
    //
    // The flag does not have to be absent from the whole FILE - the
    // homepage carries other hand-typed flags that the sweep test
    // guards - but the heading's own line must not carry one.
    const headingLine = src
      .split('\n')
      .find((l) => l.includes('COUNTRY_FLAGS.BH'));
    assert.ok(headingLine, `${label}: no line uses COUNTRY_FLAGS.BH`);
    assert.doesNotMatch(
      headingLine,
      /\u{1F1E6}-\u{1F1FF}/u,
      `${label} hand-types the flag emoji on the heading line - it must come from COUNTRY_FLAGS`
    );
  }
});

test('every local events heading imports the shared registry', () => {
  for (const { file, label } of LOCAL_EVENT_HEADINGS) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.match(
      src,
      /import\s*\{[^}]*COUNTRY_FLAGS[^}]*\}\s*from\s*'@\/lib\/country-flags'/,
      `${label} does not import COUNTRY_FLAGS from @/lib/country-flags`
    );
  }
});

test('no file in src/ RENDERS the flag of Burundi', () => {
  /*
   * The whole tree, not just the two headings. This is the regression
   * that would ship if someone typed the emoji at a new call site.
   *
   * TWO FILES ARE EXEMPT, AND THEY ARE THE POINT:
   *
   *   src/lib/country-flags.ts   and   src/lib/places-country.ts
   *
   * Both carry the Burundi emoji in their DOCUMENTATION - they are the
   * files that explain what the bug was, and they name the wrong flag
   * so a reader can recognise it. A file that explains the bug must be
   * able to write the bug down.
   *
   * Every other file must not carry it at all.
   */
  const EXEMPT = new Set([
    'src/lib/country-flags.ts',
    'src/lib/places-country.ts',
  ]);

  const offenders: string[] = [];

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.next') continue;
        walk(full);
      } else if (/\.(ts|tsx|js|jsx|cjs|mjs)$/.test(entry.name)) {
        const rel = path.relative(ROOT, full);
        if (EXEMPT.has(rel)) continue;
        const src = fs.readFileSync(full, 'utf8');
        if (src.includes(BURUNDI)) {
          offenders.push(rel);
        }
      }
    }
  };

  walk(path.join(ROOT, 'src'));
  assert.deepEqual(offenders, [], `the Burundi flag is rendered in: ${offenders.join(', ')}`);
});
