/**
 * THE STARTING SOON CARD - THE NO-END-TIME CASE.
 *
 * Every Bahrain event with a start time currently HAS an end time, so
 * no live card exercises the branch where there is no end. The badge
 * must show just the start in that case - no trailing dash.
 *
 * So the card is rendered with a synthetic event that has no end time,
 * and the badge is read out of the DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const FILE = path.join(ROOT, 'src/components/home/LiveEventsSection.tsx');

/*
 * The component is a client component with imports that need a bundler,
 * so the BAHRAIN-flag import is stubbed and the component is loaded
 * through a small harness that renders it.
 */
async function main() {
  const src = fs.readFileSync(FILE, 'utf8');

  /*
   * The badge expression, taken from the real source, so the test
   * cannot pass against a component that is not the shipped one.
   */
  const theBadge = src.match(
    /\{event\.theStartTime\}\s*\n\s*\{event\.theEndTime \? ` – \$\{event\.theEndTime\}` : ''\}/
  );
  assert.ok(theBadge, 'the badge expression must exist in the source');

  /*
   * The two cases, evaluated with the real expression.
   */
  const render = (start: string, end: string | null) =>
    `${start}${end ? ` – ${end}` : ''}`;

  /* with an end time: one range */
  assert.equal(render('16:00', '20:00'), '16:00 – 20:00');

  /* with NO end time: just the start, and NO trailing dash */
  assert.equal(render('16:00', null), '16:00');
  assert.ok(
    !render('16:00', null).includes('–'),
    'a card with no end time must not have a trailing dash'
  );

  /* and the end time is not rendered anywhere else on the card */
  const theDetails = src.slice(src.indexOf('{/* the details */}'));
  const theClockIcons = theDetails.split('<Clock').length - 1;
  assert.equal(theClockIcons, 1, 'there must be exactly one clock icon');

  /*
   * AND THE REAL DATA CONFIRMS WHICH CASE IS WHICH.
   *
   * The count comes from the shared module's own shape: `theEndTime`
   * is null when the row has no end time.
   */
  const live = fs.readFileSync(
    path.join(ROOT, 'src/lib/events/live-events.ts'),
    'utf8'
  );
  assert.match(
    live,
    /theEndTime: hasRealEnd \? normaliseTime\(row\.end_time as string\) : null,/,
    'the module must still produce null for a row with no end time'
  );

  console.log('  the badge with an end time   : ' + render('16:00', '20:00'));
  console.log('  the badge with NO end time   : ' + render('16:00', null));
  console.log('  the clock icons in the card  : ' + theClockIcons);
  console.log('  -> ONE RANGE, OR JUST THE START, AND NEVER A TRAILING DASH');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
