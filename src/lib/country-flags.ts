/**
 * THE COUNTRY FLAG SOURCE OF TRUTH.
 *
 * WHY THIS FILE EXISTS
 *
 * On 6 Dec 2026 the Places page rendered the WRONG FLAG for Bahrain: the
 * country chip showed the flag of BURUNDI, not Bahrain. The cause was a
 * hand-typed emoji in a map:
 *
 *     src/lib/places-country.ts
 *       { name: 'Bahrain', slug: 'bahrain', flag: '🇧🇮' }   <- BI, Burundi
 *
 * '🇧🇮' is U+1F1E7 U+1F1EE. The regional indicators decode to B + I.
 * Bahrain is B + H = U+1F1E7 U+1F1ED. One letter, one country, and every
 * visitor to /places saw it.
 *
 * The same defect class existed in nine other maps across the codebase, all
 * of them hand-typed emoji literals. A hand-typed emoji has no compiler
 * checking it, no type checking it, and nothing that notices when it is
 * wrong. It is only ever caught by a human noticing that a flag looks
 * wrong.
 *
 * THE FIX IS STRUCTURAL, NOT COSMETIC
 *
 * A flag emoji is not an arbitrary string. It is DERIVED from a two-letter
 * ISO 3166-1 alpha-2 code: each letter becomes a regional indicator symbol
 * at U+1F1E6 + (letter - 'A'). 'BH' -> U+1F1E7 U+1F1ED -> the flag of
 * Bahrain. Every time.
 *
 * So this module NEVER stores a hand-typed emoji. It stores the country
 * CODE and computes the flag. A typo in the map is now impossible in the
 * flag, because there is no flag in the map to typo: the worst a mistake
 * can do is name the wrong country code, and
 * tests/unit/country-flags.test.ts asserts every code against the
 * expected flag for that country.
 *
 * The alternative - correcting '🇧🇮' to '🇧🇭' and moving on - would leave nine
 * hand-typed maps in the codebase and no reason for the next one not to be
 * wrong. This file is the reason there is no next one.
 *
 * WHY ONE COUNTRY MAP AND NOT NINE
 *
 * The site had nine separate country maps, each with its own hand-typed
 * flags, each keyed differently (by display name, by slug, by country
 * name). That is how a typo survives: the map that is correct does not
 * protect the map that is not. This module is the single registry the
 * site-wide country data is checked against.
 */

/**
 * The Unicode regional indicator symbol for the letter 'A'.
 *
 * Regional indicator symbols are a contiguous block of 26 code points:
 * U+1F1E6 (A) through U+1F1FF (Z). A country flag is the pair of
 * indicators for its two letters, which is why the algorithm below is
 * exact and not a lookup table that can disagree with the code.
 */
const REGIONAL_INDICATOR_A = 0x1f1e6;

/**
 * Derive a country's flag emoji from its ISO 3166-1 alpha-2 code.
 *
 * 'BH' -> '🇧🇭' (Bahrain)
 * 'AE' -> '🇦🇪' (UAE)
 * 'SA' -> '🇸🇦' (Saudi Arabia)
 *
 * Throws on anything that is not two ASCII letters. That is deliberate:
 * a country code that is not two letters is a bug, and a flag function
 * that quietly returns a placeholder for a bad code is how a wrong flag
 * ships again.
 */
export function flagFromCountryCode(code: string): string {
  const normalised = String(code ?? '').trim().toUpperCase();

  if (!/^[A-Z]{2}$/.test(normalised)) {
    throw new Error(
      `Not a valid ISO 3166-1 alpha-2 country code: ${JSON.stringify(code)}`
    );
  }

  return String.fromCodePoint(
    REGIONAL_INDICATOR_A + (normalised.charCodeAt(0) - 65),
    REGIONAL_INDICATOR_A + (normalised.charCodeAt(1) - 65)
  );
}

/**
 * Every country referenced anywhere in the site's source, by ISO 3166-1
 * alpha-2 code.
 *
 * The list was assembled by scanning every flag emoji in src/ and decoding
 * it, so it is a faithful record of which countries the site actually
 * shows - not a list of all countries in the world. The Gulf set is here
 * because they are the core of the site; the rest are here because
 * international events, the emergency numbers page and the guide pages
 * each reference them.
 *
 * The display names are what the site shows for each country.
 */
export const COUNTRY_NAMES = {
  AE: 'UAE',
  BD: 'Bangladesh',
  BH: 'Bahrain',
  CY: 'Cyprus',
  DE: 'Germany',
  EG: 'Egypt',
  ES: 'Spain',
  FR: 'France',
  GB: 'United Kingdom',
  GR: 'Greece',
  ID: 'Indonesia',
  IN: 'India',
  IT: 'Italy',
  JO: 'Jordan',
  JP: 'Japan',
  KR: 'South Korea',
  KW: 'Kuwait',
  LB: 'Lebanon',
  LK: 'Sri Lanka',
  MA: 'Morocco',
  MY: 'Malaysia',
  NG: 'Nigeria',
  NP: 'Nepal',
  OM: 'Oman',
  PH: 'Philippines',
  PK: 'Pakistan',
  QA: 'Qatar',
  SA: 'Saudi Arabia',
  SG: 'Singapore',
  TH: 'Thailand',
  TR: 'Türkiye',
  US: 'United States',
  ZA: 'South Africa',
} as const;

/** A country code the site knows about. */
export type CountryCode = keyof typeof COUNTRY_NAMES;

/**
 * Every country code, in the order they are listed above.
 */
export const COUNTRY_CODES = Object.keys(COUNTRY_NAMES) as CountryCode[];

/**
 * The flag for every country, derived from its code.
 *
 * There is no hand-typed emoji in this file. Every value below is
 * computed by `flagFromCountryCode`.
 */
export const COUNTRY_FLAGS: Record<CountryCode, string> = Object.fromEntries(
  COUNTRY_CODES.map((code) => [code, flagFromCountryCode(code)])
) as Record<CountryCode, string>;

/**
 * The flag for a country code, or undefined for a code the site does not
 * know. Used by the country-name lookup, where an unknown country is a
 * legitimate state (an event row with an unexpected country string) and
 * must not throw.
 */
export function flagForCountryCode(code: string): string | undefined {
  const normalised = String(code ?? '').trim().toUpperCase();
  if (!(normalised in COUNTRY_NAMES)) return undefined;
  return COUNTRY_FLAGS[normalised as CountryCode];
}
