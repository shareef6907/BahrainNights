/**
 * TEXT THAT CANNOT CRASH A PAGE.
 *
 * THE BUG
 * -------
 * A description from the feed is cut with `.slice(0, 200)`. A JavaScript
 * string is UTF-16, and an emoji is TWO code units. When the cut lands
 * between them, the string ends with a LONE SURROGATE — a code unit that
 * has no partner.
 *
 *     '🗓'.slice(0, 1)  ->  '\ud83d'   (a lone high surrogate)
 *
 * A lone surrogate is not a valid text character, and `encodeURIComponent`
 * REFUSES to encode one:
 *
 *     encodeURIComponent('\ud83d')
 *     URIError: URI malformed
 *
 * So the page threw while rendering the "Add to calendar" link, and the
 * whole event page answered **HTTP 500**. One event in the table had a
 * description whose 200th character was the first half of an emoji.
 *
 * THE FIX
 * ------
 * Two rules, and they are the same rule applied at two moments:
 *
 * 1. TRUNCATE BY CODE POINT, never by code unit. `truncateText` cuts at a
 *    character boundary, so it can never produce half a character.
 * 2. ENCODE WELL-FORMED TEXT. `encodeText` removes any lone surrogate that
 *    still exists in a string we did NOT truncate (a title, a venue name,
 *    anything else the feed sent), and then encodes.
 *
 * The second rule is the belt to the first's braces: the crash happened in
 * an ENCODER, and an encoder that throws on a string it was handed is a
 * landmine for every future caller.
 */

/**
 * Replace every lone surrogate with U+FFFD (the replacement character).
 *
 * ES2024 has `String.prototype.toWellFormed`, but the browsers this site
 * supports are not guaranteed to have it, and a regex works everywhere.
 * The look-arounds match a high surrogate NOT followed by a low surrogate,
 * and a low surrogate NOT preceded by a high one.
 */
export function toWellFormedText(input: string): string {
  if (!input) return '';
  return input.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    '\uFFFD',
  );
}

/**
 * `encodeURIComponent` that cannot throw on a malformed string.
 *
 * A lone surrogate is replaced first, so the result is always encodable.
 */
export function encodeText(input: string | null | undefined): string {
  if (!input) return '';
  try {
    return encodeURIComponent(toWellFormedText(input));
  } catch {
    // Belt and braces: if anything else in the platform refuses to encode
    // this string, the link must still be built rather than take the page
    // down. An imperfect query string beats a 500.
    return encodeURIComponent(input.replace(/[\uD800-\uDFFF]/g, ''));
  }
}

/**
 * Truncate to `max` CHARACTERS (code points), never splitting a
 * surrogate pair — and never splitting a grapheme cluster either, where
 * that is cheap to avoid.
 *
 * `max` counts code points, so '🗓' counts as ONE character, not two.
 */
export function truncateText(input: string | null | undefined, max: number): string {
  if (!input) return '';
  if (max <= 0) return '';

  const characters = Array.from(input);
  if (characters.length <= max) return input;

  let cut = characters.slice(0, max).join('');

  /*
   * A trailing ZWJ or a variation selector means the last character we
   * kept is still part of a cluster that continues. Drop it rather than
   * leave a half-cluster in the text.
   */
  while (cut.length > 0) {
    const last = cut.charCodeAt(cut.length - 1);
    const isJoiner = last === 0x200d; // ZERO WIDTH JOINER
    const isVariation = last >= 0xfe00 && last <= 0xfe0f; // VARIATION SELECTOR
    if (!isJoiner && !isVariation) break;
    cut = cut.slice(0, -1);
  }

  return toWellFormedText(cut);
}
