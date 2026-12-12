/**
 * THE PUBLIC VIEWS COUNT.
 *
 * Every venue displayed its view count publicly, and most read "0
 * Views". A public zero is worse than no number, and it contradicts
 * the standing rule that venue partners are not shown visitor
 * statistics.
 *
 * So the public DISPLAY is gone. The data is not:
 *
 *   - the counting stays
 *   - the tracking stays
 *   - the admin keeps the view counts
 *
 * And the API still returns view_count, because ADMIN_VENUE_FIELDS
 * spreads PUBLIC_VENUE_FIELDS - so removing it from the public list
 * would have removed it from the admin as well. That is the reason
 * the field list is NOT changed, and this test locks that in.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(process.cwd(), 'src');

function read(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

const COMPONENT = 'components/places/PlaceDetailPageContent.tsx';

test('the Popularity card does NOT show the views figure', () => {
  const src = read(COMPONENT);

  /* the card title stays */
  assert.match(src, />Popularity</, 'the card must still be titled "Popularity"');

  /* the likes figure stays */
  assert.match(src, /venue\.like_count \|\| 0/);
  assert.match(src, />Likes</);

  /* the views figure is GONE */
  assert.doesNotMatch(
    src,
    /venue\.view_count/,
    'the venue profile must not display the view count'
  );
  assert.doesNotMatch(
    src,
    />Views</,
    'the "Views" label must not be rendered on a venue profile'
  );
});

test('the flex container stays, so the figure sits left', () => {
  const src = read(COMPONENT);

  /* the container is still there */
  assert.match(src, /<div className="flex items-center gap-4">/);

  /* and it has exactly ONE child - the likes */
  const start = src.indexOf('<div className="flex items-center gap-4">');
  assert.ok(start > 0, 'the flex container must exist');

  const block = src.slice(start, start + 700);
  const theChildren = block.split('<div>').length - 1;
  assert.equal(theChildren, 1, 'the flex container must have exactly one child');
});

test('the COUNTING is NOT stopped', () => {
  /* the public slug route still increments the view count */
  const route = read('app/api/public/venues/[slug]/route.ts');
  assert.match(route, /view_count: newViewCount/);
  assert.match(route, /\.update\(\{ view_count: newViewCount \}\)/);
  assert.match(route, /Failed to increment view count/);

  /* and the db layer still has it */
  const db = read('lib/db/venues.ts');
  assert.match(db, /updateVenue\(id, \{ view_count: venue\.view_count \+ 1 \}\)/);
});

test('the API still returns view_count, so the ADMIN keeps it', () => {
  const fields = read('lib/public-venue-fields.ts');

  /* view_count stays in the public field list */
  assert.match(
    fields,
    /'view_count',/,
    'view_count must stay in PUBLIC_VENUE_FIELDS'
  );

  /*
   * WHY IT MUST STAY.
   *
   * ADMIN_VENUE_FIELDS spreads PUBLIC_VENUE_FIELDS, so removing
   * view_count from the public list would remove it from the admin
   * list too - and the admin venue list and the admin venue detail
   * page both show the view count:
   *
   *     src/app/admin/venues/page.tsx       {venue.view_count} views
   *     src/app/admin/venues/[id]/page.tsx  {venue.view_count.toLocaleString()}
   *
   * And the admin list fetches through ADMIN_VENUE_SELECT:
   *
   *     src/lib/db/venues.ts   .select(ADMIN_VENUE_SELECT)
   *
   * So the field list is not changed, and the API still returns it.
   * The public DISPLAY is what changed.
   */
  assert.match(
    fields,
    /export const ADMIN_VENUE_FIELDS = \[\s*\n\s*\.\.\.PUBLIC_VENUE_FIELDS,/,
    'ADMIN_VENUE_FIELDS spreads PUBLIC_VENUE_FIELDS - which is why view_count must stay'
  );

  /* and the admin pages still read it */
  const adminList = read('app/admin/venues/page.tsx');
  assert.match(adminList, /venue\.view_count/);
  const adminDetail = read('app/admin/venues/[id]/page.tsx');
  assert.match(adminDetail, /venue\.view_count\.toLocaleString\(\)/);
});

test('no OTHER public venue surface shows the view count', () => {
  /*
   * The regional blog's `view_count` is a different table - the
   * articles - and it is not a venue statistic, so it is out of
   * scope here. What must not exist is a venue's view count being
   * rendered on a public page.
   */
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'admin' || entry.name === 'api') continue;
        walk(full);
      } else if (entry.name.endsWith('.tsx')) {
        files.push(full);
      }
    }
  };
  walk(path.join(SRC, 'components'));
  walk(path.join(SRC, 'app'));

  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    /* a venue's view count must never be rendered */
    if (/venue\.view_count|place\.view_count/.test(src)) {
      assert.fail(
        `${path.relative(SRC, file)} renders a venue view count. It must not.`
      );
    }
  }
});
