/**
 * THE COUNTRIES PLACES OFFERS — one list, one resolver, two consumers.
 *
 * WHY THIS IS ITS OWN MODULE
 *
 * The Places page resolves the country TWICE: once on the server (to
 * pick the rows for the first paint) and once on the client (to decide
 * which chip is selected and what to re-fetch). When those are two
 * separate implementations they drift — and they did.
 *
 * The server compared the raw URL value to the country's stored name:
 *
 *     rows.filter((v) => String(v.country || 'Bahrain') === country)
 *
 * So `?country=bahrain` — the lowercase slug the page itself writes into
 * the URL — matched NOTHING on the server, and the page rendered an
 * EMPTY first paint for the exact URL the country chips produce. The
 * client then normalised the same value and fetched 13 rows, so the
 * visitor saw the loading shell and then the grid.
 *
 * ONE RESOLVER, USED BY BOTH. The server asks "which country does this
 * URL mean?", gets a canonical name, and uses it for both the row filter
 * and the cache key.
 *
 * THE FLAGS ARE DERIVED, NOT TYPED
 *
 * This list used to carry hand-typed flag emoji:
 *
 *     { name: 'Bahrain', slug: 'bahrain', flag: '🇧🇮' }
 *
 * That '🇧🇮' is the flag of BURUNDI (U+1F1E7 U+1F1EE = B + I). Bahrain is
 * B + H = U+1F1E7 U+1F1ED. The /places country chip showed the flag of
 * the wrong country to every visitor, and nothing in the build noticed.
 *
 * The fix is that the emoji is no longer typed at all. Each entry carries
 * its ISO 3166-1 alpha-2 code, and the flag is computed from that code by
 * `flagFromCountryCode` in ./country-flags. A typo in the flag is now
 * impossible; the only thing that can be wrong is the code, and
 * tests/unit/country-flags.test.ts asserts the code for every country in
 * the site against the expected flag.
 *
 * The `flag` property is kept on each entry, so every consumer of this
 * map — the chip on /places, and anything else that reads
 * PLACES_COUNTRIES — is corrected by this one change, with no change to
 * the call sites.
 */

import { COUNTRY_FLAGS } from './country-flags';

/** The countries Places offers, in the order the chips show them. */
export const PLACES_COUNTRIES = [
  { name: 'Bahrain', slug: 'bahrain', code: 'BH', flag: COUNTRY_FLAGS.BH },
  { name: 'UAE', slug: 'uae', code: 'AE', flag: COUNTRY_FLAGS.AE },
  { name: 'Saudi Arabia', slug: 'saudi-arabia', code: 'SA', flag: COUNTRY_FLAGS.SA },
] as const;

export type PlacesCountryName = (typeof PLACES_COUNTRIES)[number]['name'];

export const DEFAULT_PLACES_COUNTRY: PlacesCountryName = 'Bahrain';

/**
 * Resolve a `?country=` value to a canonical country name.
 *
 * Accepts the slug (`bahrain`, `saudi-arabia`), the display name
 * (`Bahrain`, `Saudi Arabia`), and any casing of either. An unknown or
 * missing value resolves to Bahrain — the default, which is also the
 * country the public venues API defaults to.
 */
export function resolvePlacesCountry(value?: string | null): PlacesCountryName {
  if (!value) return DEFAULT_PLACES_COUNTRY;
  const raw = String(value).trim();
  if (!raw) return DEFAULT_PLACES_COUNTRY;

  const lowered = raw.toLowerCase();

  const bySlug = PLACES_COUNTRIES.find((c) => c.slug === lowered);
  if (bySlug) return bySlug.name;

  const byName = PLACES_COUNTRIES.find((c) => c.name.toLowerCase() === lowered);
  if (byName) return byName.name;

  return DEFAULT_PLACES_COUNTRY;
}

/**
 * The country a venue row belongs to.
 *
 * A row with no country is Bahrain: this is a Bahrain site, and untagged
 * content is local content. A row is never excluded for lacking a tag.
 */
export function venueCountry(venue: unknown): string {
  const c = String((venue as { country?: string | null } | null | undefined)?.country || '').trim();
  return c || DEFAULT_PLACES_COUNTRY;
}
