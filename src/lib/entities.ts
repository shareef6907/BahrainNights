/**
 * HTML entity decoding for stored descriptions.
 *
 * WHY THIS EXISTS
 * ---------------
 * The Platinumlist feed delivers descriptions that already contain HTML
 * entities as LITERAL characters:
 *
 *   "Grammy-nominated superstar Bryson Tiller made his mark with the
 *    breakout RIAA Diamond-certified hit &ldquo;Don&rsquo;t&rdquo;..."
 *
 * React escapes text nodes on render, so the stored `&` becomes `&amp;` in
 * the HTML and the browser shows the reader the six literal characters
 * "&rsquo;" instead of an apostrophe. Inside a `<script>` block nothing
 * decodes it at all, so the JSON-LD shipped "&rsquo;" to Google verbatim.
 *
 * Two things make this awkward rather than a one-line fix:
 *
 * 1. THE DECODER HAS TO BE SHARED. There were already two independent
 *    implementations (one in `src/lib/scrapers/bahrain-calendar.ts`, one in
 *    `src/components/SEO/AttractionListSchema.tsx`) with DIFFERENT coverage.
 *    The scraper's copy omits `&eacute;`, `&bull;`, `&deg;` and dozens of
 *    others; the schema's copy omits `&ndash;`. Any new code would have had
 *    to guess which one to copy.
 *
 * 2. THE READ PATHS ARE MANY. Fixing "the one path that was reported" is
 *    how the last bug stayed open for months: there were five read paths to
 *    the same column and only one got fixed. The decoder therefore lives in
 *    ONE place and every path that renders a stored description calls it.
 *
 * NO `@/` IMPORTS
 * ---------------
 * `scripts/platinumlist-api/` imports this file directly (as
 * `../../src/lib/entities.js`) and runs under `npx tsx` with its own
 * tsconfig that has no path aliases. An `@/` import here would break the
 * importer.
 */

/**
 * Named entities that actually occur in the description columns, plus the
 * common HTML set.
 *
 * `&lt;` and `&gt;` are DELIBERATELY ABSENT.
 *
 * Decoding them would turn an escaped `&lt;script&gt;` in a stored
 * description back into a real `<script>` tag. That string is injected into
 * JSON-LD via `JSON.stringify(...)` inside `dangerouslySetInnerHTML`, and
 * `JSON.stringify` does not escape `<` — so a decoded `<` would close the
 * script block and inject markup. Leaving `&lt;`/`&gt;` alone is safe in
 * every context (the browser renders them as `<`/`>` in a text node) and
 * cannot break out of a script block.
 */
const NAMED_ENTITIES: Record<string, string> = {
  // Core
  '&amp;': '&',
  '&quot;': '"',
  '&apos;': "'",
  '&nbsp;': ' ',

  // Quotes
  '&rsquo;': '’',
  '&lsquo;': '‘',
  '&rdquo;': '”',
  '&ldquo;': '“',
  '&sbquo;': '‚',
  '&bdquo;': '„',
  '&prime;': '′',
  '&Prime;': '″',

  // Dashes
  '&mdash;': '—',
  '&ndash;': '–',
  '&minus;': '−',
  '&hyphen;': '‐',
  '&dash;': '―',

  // Ellipsis / punctuation
  '&hellip;': '…',
  '&middot;': '·',
  '&bull;': '•',
  '&dagger;': '†',
  '&Dagger;': '‡',
  '&permil;': '‰',
  '&lsqb;': '[',
  '&rsqb;': ']',
  '&lpar;': '(',
  '&rpar;': ')',
  '&laquo;': '«',
  '&raquo;': '»',

  // Spacing / invisible
  '&ensp;': ' ',
  '&emsp;': ' ',
  '&thinsp;': ' ',
  '&shy;': '­',
  '&zwj;': '‍',
  '&zwnj;': '‌',

  // Latin-1 and friends
  '&aacute;': 'á',
  '&Aacute;': 'Á',
  '&agrave;': 'à',
  '&Agrave;': 'À',
  '&acirc;': 'â',
  '&Acirc;': 'Â',
  '&atilde;': 'ã',
  '&Atilde;': 'Ã',
  '&auml;': 'ä',
  '&Auml;': 'Ä',
  '&aring;': 'å',
  '&Aring;': 'Å',
  '&aelig;': 'æ',
  '&AElig;': 'Æ',
  '&ccedil;': 'ç',
  '&Ccedil;': 'Ç',
  '&eacute;': 'é',
  '&Eacute;': 'É',
  '&egrave;': 'è',
  '&Egrave;': 'È',
  '&ecirc;': 'ê',
  '&Ecirc;': 'Ê',
  '&euml;': 'ë',
  '&Euml;': 'Ë',
  '&iacute;': 'í',
  '&Iacute;': 'Í',
  '&igrave;': 'ì',
  '&Igrave;': 'Ì',
  '&icirc;': 'î',
  '&Icirc;': 'Î',
  '&iuml;': 'ï',
  '&Iuml;': 'Ï',
  '&ntilde;': 'ñ',
  '&Ntilde;': 'Ñ',
  '&oacute;': 'ó',
  '&Oacute;': 'Ó',
  '&ograve;': 'ò',
  '&Ograve;': 'Ò',
  '&ocirc;': 'ô',
  '&Ocirc;': 'Ô',
  '&otilde;': 'õ',
  '&Otilde;': 'Õ',
  '&ouml;': 'ö',
  '&Ouml;': 'Ö',
  '&oslash;': 'ø',
  '&Oslash;': 'Ø',
  '&uacute;': 'ú',
  '&Uacute;': 'Ú',
  '&ugrave;': 'ù',
  '&Ugrave;': 'Ù',
  '&ucirc;': 'û',
  '&Ucirc;': 'Û',
  '&uuml;': 'ü',
  '&Uuml;': 'Ü',
  '&yacute;': 'ý',
  '&Yacute;': 'Ý',
  '&yuml;': 'ÿ',
  '&szlig;': 'ß',
  '&thorn;': 'þ',
  '&eth;': 'ð',

  // Symbols
  '&copy;': '©',
  '&reg;': '®',
  '&trade;': '™',
  '&deg;': '°',
  '&plusmn;': '±',
  '&micro;': 'µ',
  '&para;': '¶',
  '&sect;': '§',
  '&times;': '×',
  '&divide;': '÷',
  '&frac12;': '½',
  '&frac14;': '¼',
  '&frac34;': '¾',
  '&sup2;': '²',
  '&sup3;': '³',
  '&euro;': '€',
  '&pound;': '£',
  '&yen;': '¥',
  '&cent;': '¢',
  '&curren;': '¤',

  // Maths / arrows / misc
  '&le;': '≤',
  '&ge;': '≥',
  '&ne;': '≠',
  '&asymp;': '≈',
  '&infin;': '∞',
  '&sum;': '∑',
  '&radic;': '√',
  '&larr;': '←',
  '&rarr;': '→',
  '&uarr;': '↑',
  '&darr;': '↓',
  '&harr;': '↔',
  '&spades;': '♠',
  '&clubs;': '♣',
  '&hearts;': '♥',
  '&diams;': '♦',
  '&star;': '☆',
  '&check;': '✓',
  '&cross;': '✗',
};

/**
 * One regex, one pass.
 *
 * The alternatives are ordered so that the numeric forms are tried before
 * the named form, and every named alternative is matched case-sensitively
 * first (the table has both `&uuml;` and `&Uuml;` entries, and a
 * case-insensitive match would collapse them).
 */
const ENTITY_PATTERN = /&(#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g;

/**
 * A code point that is not a valid character must not crash the render.
 *
 * `&lt;` AND `&gt;` ARE REFUSED HERE TOO.
 *
 * The named table omits them, but the NUMERIC forms would otherwise sneak
 * them back in: `&#60;` is a perfectly valid numeric entity and would
 * decode to a literal `<`. That matters because these strings end up in
 * JSON-LD via `JSON.stringify(...)` inside `dangerouslySetInnerHTML`, and
 * `JSON.stringify` does NOT escape `<` — so a decoded `<` can close the
 * `<script>` block and inject markup.
 *
 * Refusing the code points (rather than the spellings) closes the numeric
 * route to the same hole the table already closes for the named one.
 */
function safeFromCodePoint(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return '';
  // Lone surrogates are not valid scalar values.
  if (code >= 0xd800 && code <= 0xdfff) return '';
  // 60 = `<`, 62 = `>`. See the note above.
  if (code === 60 || code === 62) return '';
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

/**
 * Decode HTML entities in a stored description.
 *
 * SINGLE PASS, ON PURPOSE.
 *
 * A second pass would decode `&amp;rsquo;` into `’`. That is the right
 * answer for a genuinely double-encoded string, but it is also the wrong
 * answer for a string that legitimately contains the literal text
 * "&amp;rsquo;" — and, more importantly, there are ZERO double-encoded rows
 * in the database today. A second pass would therefore buy nothing and
 * could only mangle content. One pass is also what a browser does when it
 * parses HTML, so one pass keeps the stored text and the rendered text
 * consistent.
 *
 * Unknown entities are left EXACTLY as they are (`&foo;` stays `&foo;`),
 * because silently dropping them would lose content.
 */
export function decodeHtmlEntities(input: string | null | undefined): string {
  if (!input) return '';

  return input.replace(ENTITY_PATTERN, (match, body: string) => {
    if (body.charCodeAt(0) === 35 /* # */) {
      const isHex = body[1] === 'x' || body[1] === 'X';
      const digits = isHex ? body.slice(2) : body.slice(1);
      const code = parseInt(digits, isHex ? 16 : 10);
      const decoded = safeFromCodePoint(code);
      // An invalid code point leaves the original text alone.
      return decoded === '' ? match : decoded;
    }

    const named = NAMED_ENTITIES[`&${body};`];
    return named !== undefined ? named : match;
  });
}

/**
 * Decode a description that may be null/undefined.
 *
 * `null` and `''` stay `null` and `''` — callers that distinguish "no
 * description" from "empty description" keep working.
 */
export function decodeDescription(
  description: string | null | undefined,
): string | null | undefined {
  if (description === null || description === undefined) return description;
  return decodeHtmlEntities(description);
}

/**
 * Decode the description columns on an EVENT row.
 *
 * Applied to a whole row rather than to one field so that a read path
 * cannot forget the second column. `description_ar` is included because it
 * comes from the same feed and has the same defect waiting to happen; it
 * simply has no dirty rows today.
 *
 * The constraint is `object`, not a shape with `description` on it,
 * because several callers pass rows whose static type is a Supabase
 * `GenericStringError` (the generated types do not describe these tables,
 * so the query is untyped) — a shape constraint would reject them at
 * compile time and force a cast at every call site. The field access is
 * therefore dynamic and checked at runtime.
 */
export function decodeEventRow<T extends object>(row: T): T {
  const r = row as Record<string, unknown>;
  if (r.description == null && r.description_ar == null) return row;
  const out: Record<string, unknown> = { ...r };
  if (r.description != null) out.description = decodeHtmlEntities(r.description as string);
  if (r.description_ar != null) out.description_ar = decodeHtmlEntities(r.description_ar as string);
  return out as T;
}

/**
 * Decode the description columns on an ATTRACTION row.
 *
 * `short_description` is included because it is a separate column with the
 * same problem: one row currently carries `&rsquo;` in it, and the listing
 * pages read `short_description` FIRST, falling back to `description` — so
 * decoding only `description` would leave that row broken.
 */
export function decodeAttractionRow<T extends object>(row: T): T {
  const r = row as Record<string, unknown>;
  if (r.description == null && r.short_description == null) return row;
  const out: Record<string, unknown> = { ...r };
  if (r.description != null) out.description = decodeHtmlEntities(r.description as string);
  if (r.short_description != null) {
    out.short_description = decodeHtmlEntities(r.short_description as string);
  }
  return out as T;
}

/**
 * Decode the description columns on a VENUE row.
 *
 * The `venues` table is CLEAN today — a full scan of production found no
 * entities in any venue column. It is decoded anyway, for two reasons:
 *
 * 1. CONSISTENCY. The public `/api/explore/featured` route already decodes
 *    the venue description. If only that one path decoded, then a venue
 *    description containing `&amp;rsquo;` would read differently on two
 *    different endpoints — and "the same text on two pages" is exactly the
 *    class of bug this whole change exists to remove.
 * 2. THE INPUT IS NOT SANITISED AT THE SOURCE. Venue descriptions are
 *    typed by venue owners through the portal and edited by admins. The
 *    portal is a free-text field, so an entity can arrive there at any
 *    time. Decoding at the read boundary means the day it arrives, the
 *    pages are already correct.
 */
export function decodeVenueRow<T extends object>(row: T): T {
  const r = row as Record<string, unknown>;
  if (r.description == null) return row;
  const out: Record<string, unknown> = { ...r };
  out.description = decodeHtmlEntities(r.description as string);
  return out as T;
}

/** Map `decodeVenueRow` over a list of rows. */
export function decodeVenueRows<T extends object>(
  rows: T[] | null | undefined,
): T[] {
  return (rows || []).map(decodeVenueRow);
}

/**
 * Decode the free-text columns on an ARTIST row.
 *
 * The artists table has no `description` column — the free-text field is
 * `bio`, with `short_description` as the short form. Both are typed by the
 * ARTIST themselves through the registration form, which is exactly the
 * same "free-text portal field" situation as a venue description.
 *
 * The table is clean today (a full scan of production found no entities
 * in any artist column), but the input is not sanitised at the source, so
 * it is decoded at the read boundary for the same reason the venue row is.
 */
export function decodeArtistRow<T extends object>(row: T): T {
  const r = row as Record<string, unknown>;
  if (r.bio == null && r.short_description == null) return row;
  const out: Record<string, unknown> = { ...r };
  if (r.bio != null) out.bio = decodeHtmlEntities(r.bio as string);
  if (r.short_description != null) {
    out.short_description = decodeHtmlEntities(r.short_description as string);
  }
  return out as T;
}

/** Map `decodeArtistRow` over a list of rows. */
export function decodeArtistRows<T extends object>(
  rows: T[] | null | undefined,
): T[] {
  return (rows || []).map(decodeArtistRow);
}

/** Map `decodeEventRow` over a list of rows. */
export function decodeEventRows<T extends object>(rows: T[] | null | undefined): T[] {
  return (rows || []).map(decodeEventRow);
}

/** Map `decodeAttractionRow` over a list of rows. */
export function decodeAttractionRows<T extends object>(
  rows: T[] | null | undefined,
): T[] {
  return (rows || []).map(decodeAttractionRow);
}

export default decodeHtmlEntities;
