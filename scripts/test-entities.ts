#!/usr/bin/env npx tsx

/**
 * Tests for the shared HTML entity decoder.
 *
 * THE BUG UNDER TEST
 * -----------------
 * The Platinumlist feed delivers descriptions that contain HTML entities as
 * LITERAL characters — `&rsquo;`, `&ldquo;`, `&eacute;`, `&mdash;`. React
 * escapes text nodes on render, so the reader saw the six characters
 * "&rsquo;" where an apostrophe belonged, and the JSON-LD (which is inside a
 * `<script>` block and therefore decodes nothing) shipped "&rsquo;" to
 * Google verbatim.
 *
 * These tests pin the four properties the fix depends on:
 *
 *   1. EVERY entity that occurs in the production data is decoded. The list
 *      is measured, not guessed: it comes from a READ-ONLY DRY RUN of the
 *      importer against the live Platinumlist feed (1530 rows, 45 distinct
 *      entities) plus a full scan of the `events` and `attractions` tables.
 *   2. `&lt;` is NOT decoded, so a decoded description can never contain a
 *      literal `<` that could close a `<script>` block. `&gt;` IS decoded,
 *      because `>` cannot open a tag.
 *   3. A DOUBLE-ENCODED entity (`&amp;#39;`) is resolved, because the feed
 *      sends one and the old importer resolved it too.
 *   4. The resolution is bounded: `&amp;lt;` becomes `&lt;` and NOT a bare
 *      `<`, so the safety property in (2) survives the compound rule.
 *
 * Run: npx tsx scripts/test-entities.ts
 */

import {
  decodeHtmlEntities,
  decodeDescription,
  decodeEventRow,
  decodeEventRows,
  decodeAttractionRow,
  decodeAttractionRows,
} from '../src/lib/entities';
import { toSafeJsonLd } from '../src/lib/json-ld';

let passed = 0;
let failed = 0;

function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name} — expected ${e}, got ${a}`);
  }
}

console.log('\n=== the entities that actually occur in the production data ===');
// This list was produced by scanning every row of `events` and
// `attractions` in the production database AND by a read-only dry run of
// the importer against the live Platinumlist feed. It is the ground truth:
// if an entity is not here, the feed has never sent it.
//
// The last four were added after the dry run found them missing:
// `&ordm;`, `&acute;` and `&oelig;` arrived in the feed and left a
// literal "&ordm;" in front of a reader; `&gt;` arrived too.
const OBSERVED_IN_PRODUCTION = [
  '&rsquo;', '&ldquo;', '&rdquo;', '&lsquo;', '&mdash;', '&hellip;',
  '&ndash;', '&eacute;', '&Eacute;', '&iacute;', '&Iacute;', '&ccedil;',
  '&Ccedil;', '&euro;', '&Uuml;', '&uuml;', '&ouml;', '&Ouml;', '&auml;',
  '&Auml;', '&agrave;', '&Agrave;', '&egrave;', '&Egrave;', '&ecirc;',
  '&Ecirc;', '&aacute;', '&Aacute;', '&acirc;', '&Acirc;', '&iuml;',
  '&Iuml;', '&euml;', '&Euml;', '&ocirc;', '&Ocirc;', '&oacute;',
  '&Oacute;', '&ntilde;', '&Ntilde;', '&szlig;', '&thorn;', '&eth;',
  '&deg;', '&bull;', '&middot;', '&laquo;', '&raquo;', '&sbquo;', '&bdquo;',
  '&reg;', '&trade;', '&copy;', '&thinsp;', '&zwj;', '&zwnj;', '&shy;',
  '&ensp;', '&emsp;', '&minus;', '&plusmn;', '&times;', '&divide;',
  '&frac12;', '&frac14;', '&frac34;', '&sup2;', '&sup3;', '&micro;',
  '&para;', '&sect;', '&pound;', '&yen;', '&cent;', '&curren;', '&dagger;',
  '&Dagger;', '&permil;', '&lsqb;', '&rsqb;', '&lpar;', '&rpar;', '&prime;',
  '&Prime;', '&hyphen;', '&dash;', '&check;', '&cross;', '&star;',
  '&ordm;', '&ordf;', '&acute;', '&oelig;', '&OElig;', '&iexcl;', '&iquest;',
  '&gt;',
];

for (const entity of OBSERVED_IN_PRODUCTION) {
  const decoded = decodeHtmlEntities(entity);
  check(
    `${entity} is decoded`,
    decoded === entity,
    false,
  );
}

console.log('\n=== the entities that carry the actual meaning ===');
check('&rsquo;', decodeHtmlEntities('B&B&rsquo;s'), 'B&B’s');
check('&lsquo;', decodeHtmlEntities('&lsquo;Hello'), '‘Hello');
check('&ldquo;', decodeHtmlEntities('&ldquo;Quoted'), '“Quoted');
check('&rdquo;', decodeHtmlEntities('Quoted&rdquo;'), 'Quoted”');
check('&mdash;', decodeHtmlEntities('a&mdash;b'), 'a—b');
check('&ndash;', decodeHtmlEntities('a&ndash;b'), 'a–b');
check('&hellip;', decodeHtmlEntities('wait&hellip;'), 'wait…');
check('&eacute;', decodeHtmlEntities('Caf&eacute;'), 'Café');
check('&nbsp;', decodeHtmlEntities('a&nbsp;b'), 'a b');
check('&amp;', decodeHtmlEntities('Tom &amp; Jerry'), 'Tom & Jerry');
check('&middot;', decodeHtmlEntities('a&middot;b'), 'a·b');
check('&bull;', decodeHtmlEntities('a&bull;b'), 'a•b');
check('&deg;', decodeHtmlEntities('30&deg;'), '30°');
check('&copy;', decodeHtmlEntities('&copy; 2026'), '© 2026');
check('&trade;', decodeHtmlEntities('A&trade;'), 'A™');
check('&laquo;', decodeHtmlEntities('&laquo;Hi&raquo;'), '«Hi»');

console.log('\n=== numeric entities ===');
check('decimal', decodeHtmlEntities('&#8217;'), '’');
check('hexadecimal', decodeHtmlEntities('&#x2019;'), '’');
check('uppercase hex', decodeHtmlEntities('&#X2019;'), '’');
check('a plain apostrophe number', decodeHtmlEntities('&#39;'), "'");
check('an invalid code point is left alone', decodeHtmlEntities('&#x110000;'), '&#x110000;');
check('a lone surrogate is left alone', decodeHtmlEntities('&#xD800;'), '&#xD800;');

console.log('\n=== `&lt;` is deliberately NOT decoded, `&gt;` is ===');
// This is the safety property. `JSON.stringify` does not escape `<`, and
// the JSON-LD is injected with `dangerouslySetInnerHTML`, so a literal `<`
// in a description could close the `<script>` block. Leaving `&lt;` alone
// means a decoded description can never contain one.
//
// `&gt;` is the other way round, and deliberately so: `>` cannot OPEN a
// tag, and `</script` cannot be spelled without a `<`. Decoding it is safe
// everywhere, and the live feed does send it.
check('&lt; stays encoded', decodeHtmlEntities('&lt;script&gt;'), '&lt;script>');
check('&gt; is decoded', decodeHtmlEntities('a &gt; b'), 'a > b');
check('no literal < is produced', decodeHtmlEntities('&lt;').includes('<'), false);
check('the numeric < is refused too', decodeHtmlEntities('&#60;'), '&#60;');
check('the numeric > is decoded', decodeHtmlEntities('&#62;'), '>');

console.log('\n=== a DOUBLE-ENCODED entity is resolved ===');
// The feed double-escapes some descriptions. The live example is
// "Dubai&amp;#39;s" (FamilyBeatz, Studio One Hotel, Dubai — feed id
// 110296), where the feed meant an apostrophe.
//
// This is NOT a new behaviour: the importer that shipped before this
// change decoded `&amp;` BEFORE `&#39;`, so it resolved the double-encoding
// in two steps. The single-pass decoder that replaced it left `&#39;`
// behind — a regression, caught by a read-only dry run of the importer
// against the real feed rather than by any unit test.
check('&amp;#39; resolves to an apostrophe', decodeHtmlEntities('&amp;#39;'), "'");
check(
  'the live feed row resolves',
  decodeHtmlEntities('giving Dubai&amp;#39;s music-loving families'),
  "giving Dubai's music-loving families",
);
check('&amp;rsquo; resolves too', decodeHtmlEntities('&amp;rsquo;'), '’');
check('a plain &amp; is still just an ampersand', decodeHtmlEntities('Tom &amp; Jerry'), 'Tom & Jerry');
check('AT&amp;T has no entity after the ampersand', decodeHtmlEntities('AT&amp;T'), 'AT&T');
check('R&amp;D; keeps its D', decodeHtmlEntities('R&amp;D;'), 'R&D;');
check('&amp;amp; resolves to an ampersand', decodeHtmlEntities('5 &amp;amp; 6'), '5 & 6');

console.log('\n=== the compound rule does NOT break the safety property ===');
// The compound form resolves the INNER entity with the same table and the
// same code-point refusals as everything else. So `&amp;lt;` becomes
// `&lt;` — still an entity, still no literal `<` — and `&amp;#60;` becomes
// `&#60;`.
check('&amp;lt; stays encoded', decodeHtmlEntities('&amp;lt;'), '&lt;');
check('&amp;#60; stays encoded', decodeHtmlEntities('&amp;#60;'), '&#60;');
check('&amp;lt;script&amp;gt; cannot open a tag', decodeHtmlEntities('&amp;lt;script&amp;gt;'), '&lt;script>');
check(
  'nothing decodes into a literal <',
  decodeHtmlEntities('&amp;lt;script&amp;gt; &lt; &#60; &amp;#60;').includes('<'),
  false,
);

console.log('\n=== unknown entities are preserved, not dropped ===');
check('&foo; survives', decodeHtmlEntities('a &foo; b'), 'a &foo; b');
check('&notarealentity; survives', decodeHtmlEntities('&notarealentity;'), '&notarealentity;');

console.log('\n=== null, undefined and empty ===');
check('null stays null', decodeDescription(null), null);
check('undefined stays undefined', decodeDescription(undefined), undefined);
check('empty stays empty', decodeDescription(''), '');
check('decodeHtmlEntities(null) is empty', decodeHtmlEntities(null), '');

console.log('\n=== the row decoders ===');
check(
  'an event row decodes its description',
  decodeEventRow({ id: '1', description: 'B&rsquo;s', title: 'x' }),
  { id: '1', description: 'B’s', title: 'x' },
);
check(
  'an event row decodes its Arabic description',
  decodeEventRow({ id: '1', description_ar: '&mdash;' }),
  { id: '1', description_ar: '—' },
);
check(
  'an event row with no description is returned unchanged',
  decodeEventRow({ id: '1', title: 'x' }),
  { id: '1', title: 'x' },
);
check(
  'an attraction row decodes BOTH columns',
  decodeAttractionRow({ id: '1', description: '&ldquo;x&rdquo;', short_description: 'x&rsquo;' }),
  { id: '1', description: '“x”', short_description: 'x’' },
);
check(
  'a null description stays null',
  decodeEventRow({ id: '1', description: null }),
  { id: '1', description: null },
);
check('decodeEventRows over null is empty', decodeEventRows(null), []);
check('decodeAttractionRows over null is empty', decodeAttractionRows(null), []);
check(
  'decodeEventRows maps every row',
  decodeEventRows([{ description: '&rsquo;' }, { description: '&ldquo;' }]),
  [{ description: '’' }, { description: '“' }],
);
check(
  'the original row is not mutated',
  (() => {
    const row = { description: '&rsquo;' };
    decodeEventRow(row);
    return row.description;
  })(),
  '&rsquo;',
);

console.log('\n=== the JSON-LD serializer ===');
check(
  'a description cannot close the script block',
  toSafeJsonLd({ description: '</script><script>alert(1)</script>' }).includes('</script'),
  false,
);
check(
  'the value survives the round trip unchanged',
  JSON.parse(toSafeJsonLd({ description: 'B’s “quoted” & more' })).description,
  'B’s “quoted” & more',
);
check(
  'a literal < in the value survives as a literal < after parsing',
  JSON.parse(toSafeJsonLd({ description: '5 < 10' })).description,
  '5 < 10',
);
check(
  'the escaped form contains the unicode escape',
  toSafeJsonLd({ description: '<' }).includes('\\u003c'),
  true,
);

console.log(`\n${failed === 0 ? 'ALL PASS' : 'FAILURES'} — ${passed} passed, ${failed} failed\n`);
process.exit(failed === 0 ? 0 : 1);
