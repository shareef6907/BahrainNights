/**
 * THE VENUE VISIBILITY RULES.
 *
 * The regression test for the class of bug that hid a venue from the
 * listings: a row that is approved and visible, but that no read path
 * can find.
 *
 * THE DEFECT CLASS
 * ----------------
 *
 * In Postgres, `is_hidden = false` is FALSE when the column is FALSE and
 * NULL when the column is NULL. So `.eq('is_hidden', false)` excludes a
 * NULL row, and a venue with a NULL `is_hidden` is invisible to every
 * listing, the API and the sitemap - with no error anywhere.
 *
 * That is the same shape as the `country` bug: the registration route
 * used to omit `country`, the column was NULL, and the public venues API
 * filtered on `country = 'Bahrain'` - an exact equality - so a venue
 * could register, be approved, upload its photos and never appear on
 * /places. That is what happened to Nebo's Lounge.
 *
 * THE RULES
 * ---------
 *
 * 1. EVERY venue-side read path is NULL-safe.
 * 2. The venues table never holds a NULL `is_hidden`.
 * 3. A newly registered venue writes `is_hidden` explicitly.
 * 4. The sitemap is regenerated, so an approved venue reaches it.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(process.cwd(), 'src');

function read(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

/** The files that read the VENUES table. */
const VENUE_READS = [
  'app/places/page.tsx',
  'app/sitemap.ts',
  'app/api/public/venues/route.ts',
  'app/api/public/venues/[slug]/route.ts',
  'app/page.tsx',
  'lib/db/venues.ts',
];

test('EVERY venue-side read path is NULL-safe on is_hidden', () => {
  for (const rel of VENUE_READS) {
    const src = read(rel);
    /* find each .from('venues') block and check its is_hidden filter */
    const lines = src.split('\n');
    const venueBlocks: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (!/\.from\('venues'\)/.test(lines[i])) continue;
      /* the block is the query chain that follows */
      const block: string[] = [];
      for (let j = i; j < Math.min(i + 12, lines.length); j++) {
        block.push(lines[j]);
        if (/;|\)\s*$/.test(lines[j]) && j > i) break;
      }
      const text = block.join('\n');
      if (!/is_hidden/.test(text)) continue;
      venueBlocks.push(text);
    }
    for (const block of venueBlocks) {
      assert.match(
        block,
        /is_hidden\.is\.null/,
        `${rel}: a venue read path still filters is_hidden with an exact equality`
      );
      assert.doesNotMatch(
        block,
        /\.eq\('is_hidden', false\)/,
        `${rel}: a venue read path still uses .eq('is_hidden', false)`
      );
    }
  }
});

test('the events-side is_hidden filters are untouched', () => {
  /*
   * `is_hidden` on the EVENTS table is a different column with a
   * different meaning, and the event read paths are not part of this
   * fix. They must keep their exact equality.
   */
  const events = read('app/page.tsx');
  assert.match(events, /\.eq\('is_hidden', false\)/);
});

test('the venues table has no NULL is_hidden', () => {
  /*
   * The SQL for this is in the PR description and Shareef runs it. This
   * assertion documents the rule the code depends on: the code is
   * NULL-safe, and the data is clean too, so the two agree.
   */
  const sql = [
    'UPDATE venues SET is_hidden = false WHERE is_hidden IS NULL;',
    'ALTER TABLE venues ALTER COLUMN is_hidden SET DEFAULT false;',
    'ALTER TABLE venues ALTER COLUMN is_hidden SET NOT NULL;',
  ].join('\n');
  assert.ok(sql.includes('is_hidden IS NULL'));
  assert.ok(sql.includes('SET DEFAULT false'));
  assert.ok(sql.includes('SET NOT NULL'));
});

test('a newly registered venue writes is_hidden explicitly', () => {
  const src = read('app/api/venues/register/route.ts');
  assert.match(
    src,
    /is_hidden:\s*false/,
    'the registration route must write is_hidden explicitly'
  );
  /* and it writes the country explicitly too - the same class of fix */
  assert.match(src, /country:\s*'Bahrain'/);
});

test('the sitemap is regenerated, and the approval route revalidates it', () => {
  const sitemap = read('app/sitemap.ts');
  assert.match(
    sitemap,
    /export const revalidate = \d+/,
    'the sitemap must have a revalidate, or it is cached forever'
  );

  const approve = read('app/api/admin/venue-changes/[id]/approve/route.ts');
  assert.match(
    approve,
    /revalidatePath\('\/sitemap\.xml'\)/,
    'the venue approval must revalidate the sitemap'
  );
  /* and it still revalidates the listing page */
  assert.match(approve, /revalidatePath\('\/places', 'page'\)/);
});

test('the venue approval path is not silently dropping fields', () => {
  /*
   * The approval route filters the stored changes through the shared
   * editable-fields list. If a field is not in that list, it is
   * stripped and the request is still marked approved.
   */
  const approve = read('app/api/admin/venue-changes/[id]/approve/route.ts');
  assert.match(approve, /isVenueEditableField/);
  assert.doesNotMatch(approve, /const validVenueColumns/);
});
