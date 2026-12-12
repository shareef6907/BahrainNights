/**
 * THE INTERNATIONAL LIST - THE HARDENING.
 *
 * THE THREE THINGS THIS PROVES
 *
 * 1. THE SORT KEY IS NEVER NULL.
 *    `sortByDisplayDate` sorted by `getDisplayDate(a).localeCompare(...)`,
 *    and `getDisplayDate` returned `null` for a row with neither
 *    `start_date` nor `date`. `null.localeCompare` is a TypeError, and a
 *    TypeError in a sort comparator crashes the whole list.
 *
 * 2. THE CATEGORY LIST HAS NO NULL IN IT.
 *    `[...new Set(events.map(e => e.category))].sort()` put `null` in
 *    the array, and the chip rendered `{category}` - which is nothing.
 *    Every country page showed an EMPTY PILL.
 *
 * 3. THE ERROR BOUNDARY LOGS. It must not swallow.
 *    A boundary that catches an error and renders a quiet fallback
 *    turns a visible crash into a silently broken filter - much harder
 *    to find. So it has to log the error, with enough detail to
 *    identify it in production, and report it to the server.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(process.cwd(), 'src');

function read(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

test('the sort key is never null', () => {
  const src = read('lib/international-events.ts');
  const block = src.slice(src.indexOf('function sortByDisplayDate'));
  const body = block.slice(0, block.indexOf('\n}'));

  /* the comparator's key must be a string */
  assert.match(body, /getDisplayDate = \(e: InternationalEvent\): string/);

  /* and the null must be turned into a string, not passed through */
  assert.match(body, /return start \|\| ''/);
  assert.match(body, /if \(start && start >= today\)/);

  /*
   * THE RETURN THAT MATTERS IS THE FALL-THROUGH.
   *
   * `if (start && start >= today) return start;` is fine - `start` is
   * truthy there. It is the LAST return in the key function that has
   * to be safe, because that is the one that runs for a row with no
   * date at all.
   */
  const keyStart = body.indexOf('const getDisplayDate');
  const keyEnd = body.indexOf('};', keyStart);
  const key = body.slice(keyStart, keyEnd);

  assert.match(
    key,
    /return start \|\| ''/,
    'the fallback return must convert a null date into an empty string'
  );

  /* and the two guarded returns must be guarded */
  assert.match(key, /if \(start && start >= today\) return start;/);
  assert.match(key, /if \(end && end >= today\) return end;/);

  /* the comparator itself must not be handed a null */
  assert.match(body, /getDisplayDate\(a\)\.localeCompare\(getDisplayDate\(b\)\)/);
});

test('the category list has no null in it', () => {
  const src = read('app/international/[country]/CountryPageClient.tsx');

  /* the nulls are filtered out of the set */
  assert.match(
    src,
    /events\.map\(\(e\) => e\.category\)\.filter\(\(c\): c is string => Boolean\(c\)\)/,
    'the null categories must be filtered out of the chip list'
  );

  /* and the uncategorised events get their own chip with a label */
  assert.match(src, /categories\.push\(UNCATEGORISED\)/);
  assert.match(src, /UNCATEGORISED_LABEL = 'Other'/);

  /* and the filter handles the sentinel explicitly */
  assert.match(
    src,
    /selectedCategory === UNCATEGORISED\s*\n\s*\? displayedEvents\.filter\(\(e\) => !e\.category\)/,
    'the uncategorised filter must be explicit'
  );
});

test('the error boundary LOGS - it must not swallow the error', () => {
  const src = read('components/international/InternationalListErrorBoundary.tsx');

  /* it logs */
  assert.match(src, /console\.error\(/);

  /* with the details needed to identify it in production */
  assert.match(src, /theMessage: error\?\.message/);
  assert.match(src, /theStack: error\?\.stack/);
  assert.match(src, /theComponentStack/);
  assert.match(src, /theNextDigest: this\.state\.digest/);
  assert.match(src, /theRoute:/);
  assert.match(src, /theUserAgent:/);

  /* and it reports to the server, because a client-side error exists
     ONLY in the visitor's browser */
  assert.match(src, /\/api\/client-errors/);
  assert.match(src, /keepalive: true/);

  /* the fallback must not look like a designed empty state */
  assert.match(src, /We could not load these events/);
  assert.match(src, /The error has been logged/);
});

test('the client-error endpoint logs it server-side', () => {
  const src = read('app/api/client-errors/route.ts');
  assert.match(src, /console\.error\(/);
  assert.match(src, /An uncaught client-side error was reported/);
  /* and it reflects nothing back */
  assert.match(src, /theMessage: 'The error was logged\.'/);
  /* and it is bounded */
  assert.match(src, /MAX_BODY_BYTES/);
});

test('the filtered list is REPLACED, not diffed', () => {
  /*
   * THE INVISIBLE CARDS.
   *
   * Without a key that changes with the filter, framer-motion DIFFS
   * the two lists: every card that leaves animates out, and with 489
   * cards and a `layout` prop on each one, that is 489 layout
   * measurements and animations PER FILTER TAP.
   *
   * Measured on the live site, after three rounds of fast tapping:
   *
   *     the links in the DOM: 489  at opacity 0: 380
   *
   * 380 of the 489 cards were still in the DOM at opacity zero -
   * invisible, still mounted, still being measured. The DOM grew and
   * never shrank, and the grid's card count never changed when a
   * filter was applied, because the old cards were still there.
   *
   * With the key, the list is REPLACED, so the old cards unmount
   * immediately.
   */
  for (const [rel, theKey] of [
    ['app/international/InternationalPageClient.tsx', 'selectedCountry'],
    ['app/international/[country]/CountryPageClient.tsx', 'selectedCategory'],
  ]) {
    const src = read(rel);
    assert.match(
      src,
      new RegExp('<AnimatePresence key=\\{`[^`]*' + theKey),
      `${rel}: the AnimatePresence needs a key that changes with the filter`
    );
  }
});

test('the country page filters the uncategorised events explicitly', () => {
  const src = read('app/international/[country]/CountryPageClient.tsx');
  /* and the chip that filters them must be labelled */
  assert.match(src, /UNCATEGORISED_LABEL = 'Other'/);
  assert.match(src, /\{category === UNCATEGORISED \? UNCATEGORISED_LABEL : category\}/);
});

test('both international lists are wrapped in the boundary', () => {
  for (const rel of [
    'app/international/InternationalPageClient.tsx',
    'app/international/[country]/CountryPageClient.tsx',
  ]) {
    const src = read(rel);
    assert.match(
      src,
      /<InternationalListErrorBoundary name=/,
      `${rel}: the event list must be wrapped in the error boundary`
    );
    assert.match(src, /<\/InternationalListErrorBoundary>/);
  }
});
