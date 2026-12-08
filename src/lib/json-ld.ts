/**
 * Safe JSON-LD serialization.
 *
 * WHY THIS EXISTS
 * ---------------
 * Every JSON-LD block on this site is emitted as:
 *
 *   <script type="application/ld+json"
 *     dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
 *
 * `JSON.stringify` is NOT safe inside a `<script>` element. It escapes
 * quotes and backslashes, but it leaves `<` and `>` ALONE — because JSON
 * has no need to escape them. Inside an HTML `<script>` element, however,
 * the content is raw text terminated by the literal sequence `</script`.
 * So a description containing the characters `</script>` would close the
 * block early and everything after it would be parsed as markup.
 *
 * That is not hypothetical here. The stored descriptions come from a
 * third-party feed (Platinumlist) and are not sanitised at the source. A
 * description of "5 < 10 > 2" is harmless, but a feed item titled with a
 * literal `</script>` would inject markup into every page that renders it.
 *
 * THE FIX
 * -------
 * Escape the three characters that matter, as JSON unicode escapes. This is
 * what `JSON.stringify` does NOT do, and it is the standard mitigation:
 *
 *   `<`  ->  `<`   (a JSON string can contain this; it is just a
 *                    character reference that only a JSON parser resolves)
 *   `>`  ->  `>`
 *   `&`  ->  `&`
 *
 * The result is byte-for-byte the same JSON value — a JSON parser sees the
 * identical string — but the raw text can no longer form `</script` or
 * start an HTML entity. Google reads the JSON, not the escaped form.
 *
 * WHY A SHARED HELPER
 * -------------------
 * There are at least five JSON-LD components in this repo, each with its
 * own `JSON.stringify` call. A fix applied to one of them is a fix applied
 * to one of them. This helper is the single place the escaping happens.
 */

/**
 * Serialize a value to JSON-LD-safe text.
 *
 * The escaping is applied to the SERIALIZED STRING, not to the values
 * before serialization — escaping before would double-encode any `&` that
 * is already part of a unicode escape sequence.
 */
export function toSafeJsonLd(schema: unknown): string {
  return JSON.stringify(schema)
    // `<` and `>` — prevent `</script>` from closing the block early.
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    // `&` — prevent an HTML entity or a `<!--` sequence from being
    // interpreted. Harmless in JSON, and the standard pairing with the
    // two above.
    .replace(/&/g, '\\u0026');
}

export default toSafeJsonLd;
