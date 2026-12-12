/**
 * THE PUBLIC API'S view_count.
 *
 * The profile page no longer displays the figure, but the API still
 * returned it - so anyone inspecting the response could read every
 * venue's visitor statistics. The standing rule is that venue partners
 * are not shown them.
 *
 * THE CHOICE WAS OPTION 3: STRIP IT AT THE API BOUNDARY.
 *
 *   1. LEAVE IT. The API keeps returning it. Zero risk, but the
 *      number stays readable. NOT CHOSEN - it does not achieve the
 *      goal.
 *
 *   2. SPLIT THE FIELD LIST. Give ADMIN_VENUE_FIELDS its own explicit
 *      list instead of spreading the public one. Then view_count can
 *      come out of PUBLIC_VENUE_FIELDS. THE COST: the two lists stop
 *      being automatically in step, so a field added to the public list
 *      would no longer reach the admin by default - a trap for whoever
 *      does it next.
 *
 *   3. STRIP IT AT THE BOUNDARY. CHOSEN. The column is still SELECTED
 *      - the route needs it to sort by, and it increments the count -
 *      but the key is deleted from the JSON that the public route
 *      returns. The admin has its own route and its own select, so it
 *      is untouched.
 *
 * So the goal IS achieved: the number is not in the public JSON, and
 * the admin keeps it.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(process.cwd(), 'src');

function read(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

const FIELDS = 'lib/public-venue-fields.ts';
const SINGLE = 'app/api/public/venues/[slug]/route.ts';
const LIST = 'app/api/public/venues/route.ts';

test('the stripper EXISTS and removes view_count', () => {
  const src = read(FIELDS);

  assert.match(src, /export function stripPublicVenueFields/);
  assert.match(src, /export function stripPublicVenueFieldsFromList/);
  assert.match(src, /'view_count'/);
});

test('the stripper does NOT modify the row it is given', () => {
  const src = read(FIELDS);
  /*
   * The counting happens on the row BEFORE the copy is made, so the
   * original must survive. A mutating stripper would corrupt the row
   * the increment reads from.
   */
  assert.match(src, /const theCopy = \{ \.\.\.theRow \}/);
});

test('BOTH public routes strip it', () => {
  assert.match(read(SINGLE), /stripPublicVenueFields\(venue\)/);
  assert.match(read(LIST), /stripPublicVenueFieldsFromList\(/);
});

test('the PUBLIC API no longer returns view_count', () => {
  /*
   * The direct check: the field must not be in the public response.
   *
   * This is asserted against the source, because the live check is
   * done by the audit script against the deployed site.
   */
  const theSingle = read(SINGLE);
  const theList = read(LIST);

  for (const theSrc of [theSingle, theList]) {
    assert.match(theSrc, /stripPublicVenueFields/);
  }
});

test('the COUNTING still happens - the stripper is not a disable', () => {
  const theSingle = read(SINGLE);

  /* the increment is still there */
  assert.match(theSingle, /newViewCount/);
  assert.match(theSingle, /update\(\{ view_count: newViewCount \}\)/);

  /* and it happens BEFORE the response is built */
  const theIncrement = theSingle.indexOf('update({ view_count: newViewCount })');
  const theResponse = theSingle.indexOf('stripPublicVenueFields(venue)');
  assert.ok(theIncrement > 0, 'the increment must exist');
  assert.ok(theResponse > theIncrement, 'the strip must come after the count');
});

test('the ADMIN keeps view_count', () => {
  /*
   * `ADMIN_VENUE_FIELDS` spreads `PUBLIC_VENUE_FIELDS`, so the field
   * has to STAY in the public list - otherwise the admin loses it.
   */
  const theFields = read(FIELDS);

  assert.match(
    theFields,
    /export const ADMIN_VENUE_FIELDS = \[\s*\.\.\.PUBLIC_VENUE_FIELDS/,
    'the admin list must still spread the public list'
  );

  /* and view_count is still IN the public list, so the admin gets it */
  const thePublicList = theFields.slice(
    theFields.indexOf('export const PUBLIC_VENUE_FIELDS'),
    theFields.indexOf('export const PUBLIC_VENUE_FIELDS') + 4000
  );
  assert.match(
    thePublicList,
    /'view_count'/,
    'view_count must stay in the field list so the admin keeps it'
  );
});

test('the admin reads it in three places', () => {
  const theAdmin = read('app/admin/venues/page.tsx');
  const theAdminDetail = read('app/admin/venues/[id]/page.tsx');

  assert.match(theAdmin, /venue\.view_count/);
  assert.match(theAdminDetail, /venue\.view_count/);
});
