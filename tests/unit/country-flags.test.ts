/**
 * THE COUNTRY FLAG TEST.
 *
 * WHY THIS TEST EXISTS
 *
 * On 6 Dec 2026 the /places country chip for Bahrain rendered the flag of
 * BURUNDI. The cause was a hand-typed emoji in a map:
 *
 *     { name: 'Bahrain', slug: 'bahrain', flag: '🇧🇮' }
 *
 * '🇧🇮' is U+1F1E7 U+1F1EE -> the regional indicators decode to B + I.
 * Bahrain is B + H -> U+1F1E7 U+1F1ED.
 *
 * A hand-typed emoji is invisible to every tool in the build. TypeScript
 * cannot check it, ESLint cannot check it, the content gate cannot check
 * it. It is only ever caught by a human noticing that a flag looks wrong,
 * and on a page with three country chips that nobody does.
 *
 * This test makes the class of bug impossible to ship again. It asserts
 * the expected flag for EVERY country the site shows, against the code
 * that country is keyed by.
 *
 * RUN IT
 *
 *     npx tsx --test tests/unit/country-flags.test.ts
 *
 * `tsx` is already a devDependency. It is used here rather than plain
 * `node --test` because Node's own TypeScript stripping resolves imports
 * as ESM and so cannot follow this project's extensionless relative
 * imports (`./country-flags`), which every other module in src/ uses.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  COUNTRY_CODES,
  COUNTRY_FLAGS,
  COUNTRY_NAMES,
  flagForCountryCode,
  flagFromCountryCode,
} from '../../src/lib/country-flags';

import { PLACES_COUNTRIES, resolvePlacesCountry } from '../../src/lib/places-country';

/**
 * The expected flag for every country the site shows, written out by
 * hand as the ground truth this test measures against.
 *
 * These are the correct Unicode sequences, spelled out so that a reader
 * can check them without a reference table:
 *
 *   U+1F1E6..U+1F1FF are the 26 REGIONAL INDICATOR symbols, A..Z.
 *   A country flag is the pair of indicators for its two letters.
 *     B = U+1F1E7   H = U+1F1ED   ->  U+1F1E7 U+1F1ED  =  Bahrain
 *     A = U+1F1E6   E = U+1F1EA   ->  U+1F1E6 U+1F1EA  =  UAE
 *
 * The emoji are also written literally beside the code points, because
 * the literal is what a human sees and the code points are what proves it.
 */
const EXPECTED: Record<string, { codePoints: string; emoji: string }> = {
  AE: { codePoints: 'U+1F1E6 U+1F1EA', emoji: '🇦🇪' },
  BD: { codePoints: 'U+1F1E7 U+1F1E9', emoji: '🇧🇩' },
  BH: { codePoints: 'U+1F1E7 U+1F1ED', emoji: '🇧🇭' },
  CY: { codePoints: 'U+1F1E8 U+1F1FE', emoji: '🇨🇾' },
  DE: { codePoints: 'U+1F1E9 U+1F1EA', emoji: '🇩🇪' },
  EG: { codePoints: 'U+1F1EA U+1F1EC', emoji: '🇪🇬' },
  ES: { codePoints: 'U+1F1EA U+1F1F8', emoji: '🇪🇸' },
  FR: { codePoints: 'U+1F1EB U+1F1F7', emoji: '🇫🇷' },
  GB: { codePoints: 'U+1F1EC U+1F1E7', emoji: '🇬🇧' },
  GR: { codePoints: 'U+1F1EC U+1F1F7', emoji: '🇬🇷' },
  ID: { codePoints: 'U+1F1EE U+1F1E9', emoji: '🇮🇩' },
  IN: { codePoints: 'U+1F1EE U+1F1F3', emoji: '🇮🇳' },
  IT: { codePoints: 'U+1F1EE U+1F1F9', emoji: '🇮🇹' },
  JO: { codePoints: 'U+1F1EF U+1F1F4', emoji: '🇯🇴' },
  JP: { codePoints: 'U+1F1EF U+1F1F5', emoji: '🇯🇵' },
  KR: { codePoints: 'U+1F1F0 U+1F1F7', emoji: '🇰🇷' },
  KW: { codePoints: 'U+1F1F0 U+1F1FC', emoji: '🇰🇼' },
  LB: { codePoints: 'U+1F1F1 U+1F1E7', emoji: '🇱🇧' },
  LK: { codePoints: 'U+1F1F1 U+1F1F0', emoji: '🇱🇰' },
  MA: { codePoints: 'U+1F1F2 U+1F1E6', emoji: '🇲🇦' },
  MY: { codePoints: 'U+1F1F2 U+1F1FE', emoji: '🇲🇾' },
  NG: { codePoints: 'U+1F1F3 U+1F1EC', emoji: '🇳🇬' },
  NP: { codePoints: 'U+1F1F3 U+1F1F5', emoji: '🇳🇵' },
  OM: { codePoints: 'U+1F1F4 U+1F1F2', emoji: '🇴🇲' },
  PH: { codePoints: 'U+1F1F5 U+1F1ED', emoji: '🇵🇭' },
  PK: { codePoints: 'U+1F1F5 U+1F1F0', emoji: '🇵🇰' },
  QA: { codePoints: 'U+1F1F6 U+1F1E6', emoji: '🇶🇦' },
  SA: { codePoints: 'U+1F1F8 U+1F1E6', emoji: '🇸🇦' },
  SG: { codePoints: 'U+1F1F8 U+1F1EC', emoji: '🇸🇬' },
  TH: { codePoints: 'U+1F1F9 U+1F1ED', emoji: '🇹🇭' },
  TR: { codePoints: 'U+1F1F9 U+1F1F7', emoji: '🇹🇷' },
  US: { codePoints: 'U+1F1FA U+1F1F8', emoji: '🇺🇸' },
  ZA: { codePoints: 'U+1F1FF U+1F1E6', emoji: '🇿🇦' },
};

// ---------------------------------------------------------------------------
// The bug this test was written for.
// ---------------------------------------------------------------------------

test('Bahrain renders the flag of Bahrain, not the flag of Burundi', () => {
  // The regression, stated in full: the Places chip showed U+1F1E7 U+1F1EE,
  // which is B + I, the flag of Burundi.
  const burundi = String.fromCodePoint(0x1f1e7, 0x1f1ee);
  const bahrain = String.fromCodePoint(0x1f1e7, 0x1f1ed);

  assert.notEqual(bahrain, burundi, 'the two flags must be different');
  assert.equal(COUNTRY_FLAGS.BH, bahrain);
  assert.notEqual(COUNTRY_FLAGS.BH, burundi);

  const placesBahrain = PLACES_COUNTRIES.find((c) => c.name === 'Bahrain');
  assert.ok(placesBahrain, 'Bahrain must be one of the Places countries');
  assert.equal(placesBahrain.flag, bahrain);
  assert.equal(placesBahrain.code, 'BH');
});

// ---------------------------------------------------------------------------
// Every country, code -> flag.
// ---------------------------------------------------------------------------

test('every country code produces the flag of that country', () => {
  for (const code of COUNTRY_CODES) {
    const expected = EXPECTED[code];
    assert.ok(expected, `no expected flag recorded for ${code}`);

    const actual = flagFromCountryCode(code);
    assert.equal(
      actual,
      expected.emoji,
      `${code} (${COUNTRY_NAMES[code]}) produced the wrong flag`
    );

    // The same assertion in code points, so a failure message names the
    // exact characters rather than two emoji that look alike.
    const points = Array.from(actual)
      .map((ch) => `U+${ch.codePointAt(0)!.toString(16).toUpperCase()}`)
      .join(' ');
    assert.equal(points, expected.codePoints, `${code} produced ${points}`);
  }
});

test('the COUNTRY_FLAGS map matches the derivation for every country', () => {
  for (const code of COUNTRY_CODES) {
    assert.equal(COUNTRY_FLAGS[code], flagFromCountryCode(code), code);
  }
});

test('every country in the map has an expected flag recorded', () => {
  // Catches a country being ADDED to the map without a ground truth entry.
  // A new country with no recorded expectation would otherwise slip through
  // the loop above, because `assert.ok(expected)` would fail — but only if
  // the loop reached it. This asserts the counts agree from both sides.
  assert.deepEqual(
    Object.keys(EXPECTED).sort(),
    [...COUNTRY_CODES].sort(),
    'the expected-flag table and the country map disagree'
  );
});

test('the flag derivation rejects anything that is not a country code', () => {
  assert.throws(() => flagFromCountryCode(''), /valid ISO 3166-1/);
  assert.throws(() => flagFromCountryCode('B'), /valid ISO 3166-1/);
  assert.throws(() => flagFromCountryCode('BHH'), /valid ISO 3166-1/);
  assert.throws(() => flagFromCountryCode('12'), /valid ISO 3166-1/);
  assert.throws(() => flagFromCountryCode('B1'), /valid ISO 3166-1/);
});

test('flagFromCountryCode accepts a lower-case code', () => {
  assert.equal(flagFromCountryCode('bh'), flagFromCountryCode('BH'));
});

test('flagForCountryCode returns undefined for a country the site does not show', () => {
  assert.equal(flagForCountryCode('BI'), undefined, 'Burundi is not on this site');
  assert.equal(flagForCountryCode('ZZ'), undefined);
  assert.equal(flagForCountryCode('BH'), COUNTRY_FLAGS.BH);
});

// ---------------------------------------------------------------------------
// The Places map specifically: this is what /places renders.
// ---------------------------------------------------------------------------

test('every Places country has the flag of the country it names', () => {
  const byName: Record<string, string> = {
    Bahrain: 'BH',
    UAE: 'AE',
    'Saudi Arabia': 'SA',
  };

  for (const country of PLACES_COUNTRIES) {
    const code = byName[country.name];
    assert.ok(code, `unexpected Places country: ${country.name}`);
    assert.equal(country.code, code, `${country.name} is keyed to the wrong code`);
    assert.equal(
      country.flag,
      flagFromCountryCode(code),
      `${country.name} renders the wrong flag`
    );
  }
});

test('the Places country resolver still resolves slugs and names', () => {
  assert.equal(resolvePlacesCountry('bahrain'), 'Bahrain');
  assert.equal(resolvePlacesCountry('Bahrain'), 'Bahrain');
  assert.equal(resolvePlacesCountry('uae'), 'UAE');
  assert.equal(resolvePlacesCountry('saudi-arabia'), 'Saudi Arabia');
  assert.equal(resolvePlacesCountry('Saudi Arabia'), 'Saudi Arabia');
  assert.equal(resolvePlacesCountry('nonsense'), 'Bahrain');
  assert.equal(resolvePlacesCountry(null), 'Bahrain');
});
