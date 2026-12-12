/**
 * THE STARTING SOON CARD - THE TIME RANGE.
 *
 * The badge used to carry the start time, and the row below carried
 * the END time on its own with an identical clock icon and no label.
 * A card reading "16:00 ... 20:00" looks like two conflicting start
 * times.
 *
 * It is now ONE range in the badge:
 *
 *     {event.theStartTime}{event.theEndTime ? ` – ${event.theEndTime}` : ''}
 *
 * and the row below carries the venue and the flag only.
 *
 * The times themselves are NOT changed - they come from the shared
 * module and they are correct. This is presentation only.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(process.cwd(), 'src');

function read(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

const FILE = 'components/home/LiveEventsSection.tsx';

test('the badge carries the time as ONE range', () => {
  const src = read(FILE);

  assert.match(
    src,
    /\{event\.theStartTime\}\s*\n\s*\{event\.theEndTime \? ` – \$\{event\.theEndTime\}` : ''\}/,
    'the badge must carry the start and the end as one range'
  );
});

test('the end time is NOT rendered on its own below', () => {
  const src = read(FILE);

  /*
   * The end time must appear EXACTLY ONCE in the file - in the badge.
   *
   * Before this fix it appeared twice: in the badge and again in the
   * bottom row, with an identical clock icon and no label. That is
   * what made the card look like it had two conflicting start times.
   */
  const theOccurrences = src.split('event.theEndTime').length - 1;
  assert.equal(
    theOccurrences,
    2,
    'theEndTime must appear exactly twice in the source: the read and the use in the badge'
  );

  /* and there must be no second Clock icon in the details block */
  const detailsBlock = src.slice(src.indexOf('{/* the details */}'));
  const clockIcons = detailsBlock.split('<Clock').length - 1;
  assert.equal(
    clockIcons,
    1,
    'the details block must have exactly ONE clock icon - the badge'
  );
});

test('the bottom row still has the venue and the flag', () => {
  const src = read(FILE);
  const rowBlock = src.slice(
    src.indexOf('className="flex items-center gap-4 mt-2 text-sm text-gray-400"')
  );
  const row = rowBlock.slice(0, rowBlock.indexOf('</div>'));

  assert.match(row, /MapPin/, 'the venue must still be there');
  assert.match(row, /venue_name/, 'the venue name must still be there');
  assert.match(row, /COUNTRY_FLAGS\.BH/, 'the flag must still be there');
});

test('the time CALCULATION is untouched', () => {
  /*
   * The times come from the shared module. This change is
   * presentation only, so the module must not have been touched by
   * the same change.
   */
  const live = read('lib/events/live-events.ts');
  assert.match(live, /theEndTime: endTime,/);
  assert.match(live, /theEndTime: hasRealEnd \? normaliseTime\(row\.end_time as string\) : null,/);

  /* and the component does not compute a time of its own */
  const src = read(FILE);
  assert.doesNotMatch(
    src,
    /theStartTime\s*[:=]\s*/,
    'the component must not compute the start time'
  );
  assert.doesNotMatch(src, /normaliseTime|new Date\(/);
});
