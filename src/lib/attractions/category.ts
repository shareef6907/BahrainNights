/**
 * THE ATTRACTION CATEGORY SLUGS — ONE RESOLVER, SHARED BY THE SERVER AND THE
 * CLIENT.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * `/attractions?category=<x>` used to be ignored completely: the page never
 * read the parameter, so every one of those links rendered the whole list.
 * The header dropdown has six of them, so a visitor who clicked "Water
 * Sports" got all 37 attractions and no indication that a filter had been
 * asked for.
 *
 * A second problem sits underneath the first: the slugs in the links are not
 * the strings the `attractions.category` column stores.
 *
 *   link says        column stores      active rows
 *   ---------------  -----------------  -----------
 *   tour             tours              8
 *   water-sports     water-sports       10
 *   indoor           indoor-activities  2
 *   sightseeing      (nothing)          0
 *   boat-tour        boat-tours         14
 *   desert-safari    (nothing)          0
 *
 * So even a correct implementation would have filtered `?category=tour` to
 * zero rows, because the column says `tours`.
 *
 * THE RULE
 * --------
 * One resolver, imported by both sides. If the server and the client each
 * had their own alias table they would drift, and the drift would show up
 * as a flash of the wrong category — which is exactly the class of bug this
 * page just had.
 */

/**
 * Every slug that has ever been linked, mapped to the category it means.
 *
 * `sightseeing` maps to `tours` on purpose: the Muharraq heritage walks,
 * the archaeology tour and the pearling trail are the sightseeing, and the
 * source stores them under `tours`.
 *
 * `desert-safari` is deliberately ABSENT. There is no desert-safari
 * attraction in the database, so there is nothing honest to point it at.
 * A link that says "Desert Safari" must not quietly render the boat tours.
 * It resolves to nothing, and the page says so in plain words.
 */
export const ATTRACTION_CATEGORY_ALIASES: Record<string, string> = {
  'tour': 'tours',
  'tours': 'tours',
  'sightseeing': 'tours',
  'boat-tour': 'boat-tours',
  'boat-tours': 'boat-tours',
  'indoor': 'indoor-activities',
  'indoor-activities': 'indoor-activities',
  'water-sports': 'water-sports',
  'theme-park': 'theme-parks',
  'theme-parks': 'theme-parks',
  'attraction': 'attractions',
  'attractions': 'attractions',
  'family-kids': 'Family & Kids',
  'family': 'Family & Kids',
  'Family & Kids': 'Family & Kids',
};

/**
 * Resolve a `?category=` value to a category the database actually stores.
 *
 * `available` is the list of categories that have ACTIVE rows right now.
 * A category that exists in the table but whose rows are all inactive
 * (`Family & Kids`, `theme-parks`) resolves to nothing — it has nothing to
 * show, and saying so is better than showing a count of zero under a chip
 * that looks like a real category.
 *
 * Returns null when the value means nothing. The caller must then show an
 * honest empty state — NOT the whole list. A link that says "Desert Safari"
 * may never quietly render every attraction on the site.
 */
export function resolveAttractionCategory(
  value: string | null | undefined,
  available?: string[]
): string | null {
  if (!value) return null;
  const raw = value.trim();
  if (!raw) return null;
  const resolved = ATTRACTION_CATEGORY_ALIASES[raw] ?? ATTRACTION_CATEGORY_ALIASES[raw.toLowerCase()];
  if (!resolved) return null;
  if (available && !available.includes(resolved)) return null;
  return resolved;
}

/** The raw `?category=` value, if the URL carries one at all. */
export function requestedAttractionCategory(value: string | null | undefined): string | null {
  if (!value) return null;
  const raw = value.trim();
  return raw ? raw : null;
}
