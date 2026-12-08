#!/usr/bin/env npx tsx
/**
 * Guards against the HTML-entity bug class reopening.
 *
 * WHY THIS EXISTS
 * ---------------
 * A reader on bahrainnights.com saw `&rsquo;` where an apostrophe
 * belonged, and Google received the same six characters in the structured
 * data. The cause was that the stored descriptions already contain HTML
 * entities as LITERAL characters, and nothing decoded them on the way out.
 *
 * Fixing it was not a one-line change, and the reason is worth recording:
 *
 *   1. There were already TWO independent decoders, with different
 *      coverage. A third copy is how this class of bug spreads.
 *   2. There were FIVE read paths to the same column and only one had been
 *      fixed.
 *   3. The write path (`cleanDescription`) had to change too, or the next
 *      sync would put the entities straight back.
 *
 * AND THE MOST IMPORTANT ONE:
 *
 *   4. Changing `cleanDescription` from "decode six entities in sequence"
 *      to "decode one pass" SILENTLY BROKE the double-encoded case. The
 *      feed sends `&amp;#39;` where it means an apostrophe, and the old
 *      code resolved it because it decoded `&amp;` BEFORE `&#39;`. The
 *      single-pass version left `&#39;` in front of the reader.
 *
 *      NO UNIT TEST CAUGHT THAT, because the tests were written from my
 *      assumption about the feed. What caught it was a READ-ONLY DRY RUN
 *      of the importer against the live Platinumlist feed — 1530 rows, and
 *      one of them was double-encoded.
 *
 *      That is why this script exists. It checks the DECODER against a
 *      pinned list of the entities the feed actually sends (measured, not
 *      guessed), and it checks the DATA the read layer would actually
 *      render.
 *
 * WHAT IT CHECKS
 * --------------
 *   1. Every entity the live feed sends is decoded. The list is pinned
 *      from the 2026-12-06 dry run — 45 distinct spellings.
 *   2. The SAFETY property: `&lt;` never becomes a literal `<`, so a
 *      description cannot close a `<script>` block. `&gt;` is allowed,
 *      because `>` cannot open a tag.
 *   3. The COMPOUND case is resolved, and resolving it does not break (2).
 *   4. THE DATA: applying the read layer to every stored row in `events`
 *      and `attractions` leaves no row that would show a reader a literal
 *      entity sequence.
 *
 * Read-only. It writes nothing.
 *
 * Exits non-zero if any check fails.
 *
 * Run: npx tsx scripts/verify-entity-rendering.ts
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeEventRows, decodeAttractionRows, decodeHtmlEntities } from '../src/lib/entities';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Every entity the live Platinumlist feed sends.
 *
 * MEASURED, NOT GUESSED. From a read-only dry run of the importer against
 * the live feed on 2026-12-06: 1530 rows, 45 distinct spellings.
 *
 * The last four were MISSING from the decoder when that dry run ran, and
 * each one left a literal "&ordm;" in front of a reader. If the feed ever
 * starts sending a new entity, check 4 below is what will notice — this
 * list only proves the ones already seen.
 */
const FEED_ENTITIES = [
  '&nbsp;', '&rsquo;', '&bull;', '&amp;', '&mdash;', '&ndash;', '&ldquo;',
  '&rdquo;', '&eacute;', '&hellip;', '&reg;', '&euro;', '&uuml;', '&trade;',
  '&deg;', '&lsquo;', '&iacute;', '&iuml;', '&ccedil;', '&ouml;', '&oacute;',
  '&egrave;', '&ocirc;', '&middot;', '&copy;', '&aacute;', '&times;',
  '&ntilde;', '&euml;', '&agrave;', '&Eacute;', '&auml;', '&acirc;',
  '&Ccedil;', '&ecirc;', '&ograve;', '&ordm;', '&gt;', '&zwj;', '&acute;',
  '&oelig;', '&Oacute;', '&Ouml;', '&Uuml;', '&Iacute;',
];

/** Anything that looks like an entity, named or numeric. */
const ENTITY_LIKE = /&(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);/g;

const failures: string[] = [];
const notes: string[] = [];

function fail(message: string) {
  failures.push(message);
  console.log(`  FAIL  ${message}`);
}

function pass(message: string) {
  console.log(`  PASS  ${message}`);
}

async function main() {
// ---------------------------------------------------------------- check 1
console.log('\n=== 1. every entity the live feed sends is decoded ===');
const undecoded = FEED_ENTITIES.filter((e) => decodeHtmlEntities(e) === e);
if (undecoded.length) {
  fail(`${undecoded.length} feed entity/entities are NOT decoded: ${undecoded.join(' ')}`);
} else {
  pass(`all ${FEED_ENTITIES.length} feed entities are decoded`);
}

// ---------------------------------------------------------------- check 2
console.log('\n=== 2. a decoded description can never contain a literal < ===');
const ltCases: Array<[string, string]> = [
  ['&lt;', '&lt;'],
  ['&#60;', '&#60;'],
  ['&amp;lt;', '&lt;'],
  ['&amp;#60;', '&#60;'],
  ['&lt;script&gt;', '&lt;script>'],
];
for (const [input, expected] of ltCases) {
  const actual = decodeHtmlEntities(input);
  if (actual === expected) pass(`${JSON.stringify(input)} -> ${JSON.stringify(actual)}`);
  else fail(`${JSON.stringify(input)} -> ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}
if (decodeHtmlEntities('&lt;').includes('<')) {
  fail('&lt; produced a literal <');
} else {
  pass('&lt; produces no literal <');
}

// ---------------------------------------------------------------- check 3
console.log('\n=== 3. the compound (double-encoded) case is resolved ===');
const compoundCases: Array<[string, string]> = [
  ['&amp;#39;', "'"],            // the live feed row (FamilyBeatz, Dubai)
  ['&amp;rsquo;', '’'],
  ['Tom &amp; Jerry', 'Tom & Jerry'],
  ['AT&amp;T', 'AT&T'],
  ['R&amp;D;', 'R&D;'],
];
for (const [input, expected] of compoundCases) {
  const actual = decodeHtmlEntities(input);
  if (actual === expected) pass(`${JSON.stringify(input)} -> ${JSON.stringify(actual)}`);
  else fail(`${JSON.stringify(input)} -> ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}

// ---------------------------------------------------------------- check 4
console.log('\n=== 4. no stored row would show a reader a literal entity ===');

function envVar(key: string): string | undefined {
  if (process.env[key]) return process.env[key];
  try {
    const env = readFileSync(join(ROOT, '.env.local'), 'utf8');
    const m = env.match(new RegExp('^' + key + '=(.*)$', 'm'));
    return m ? m[1].replace(/^["']|["']$/g, '') : undefined;
  } catch {
    return undefined;
  }
}

const url = envVar('NEXT_PUBLIC_SUPABASE_URL');
const key = envVar('SUPABASE_SERVICE_ROLE_KEY');

if (!url || !key) {
  notes.push(
    'SKIPPED the data check: NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set. ' +
      'The read layer is still checked by checks 1-3.',
  );
  console.log(`  SKIP  ${notes[notes.length - 1]}`);
} else {
  const sb = createClient(url, key);

  async function checkTable(
    table: string,
    decode: (rows: unknown[]) => Record<string, unknown>[],
    fields: string[],
  ) {
    const { data, error } = await sb.from(table).select('*');
    if (error) {
      fail(`${table}: ${error.message}`);
      return;
    }
    const decoded = decode(data || []);
    let visible = 0;
    const entities = new Map<string, number>();
    const examples: string[] = [];

    for (const row of decoded) {
      for (const field of fields) {
        const value = row[field];
        if (typeof value !== 'string') continue;
        const matches = value.match(ENTITY_LIKE);
        if (!matches) continue;
        visible++;
        for (const m of matches) entities.set(m, (entities.get(m) || 0) + 1);
        if (examples.length < 5) {
          const i = value.search(ENTITY_LIKE)!;
          examples.push(
            `${table}.${field}: ${JSON.stringify(value.slice(Math.max(0, i - 45), i + 45))}`,
          );
        }
      }
    }

    if (visible === 0) {
      pass(`${table}: ${decoded.length} rows, 0 would show a literal entity`);
    } else {
      fail(
        `${table}: ${visible} row(s) would still show a literal entity ` +
          `(${[...entities.entries()].map(([k, v]) => `${k}×${v}`).join(' ')})`,
      );
      for (const e of examples) console.log(`          ${e}`);
    }
  }

  await checkTable('events', decodeEventRows, ['description', 'description_ar']);
  await checkTable('attractions', decodeAttractionRows, ['description', 'short_description']);
}

console.log('');
for (const n of notes) console.log(`  NOTE  ${n}`);

if (failures.length) {
  console.log(`\nFAILURES — ${failures.length} check(s) failed\n`);
  process.exit(1);
}
console.log('\nALL PASS — the entity bug class is closed\n');
process.exit(0);
}

main().catch((error) => {
  console.error('FAILED:', error);
  process.exit(1);
});
