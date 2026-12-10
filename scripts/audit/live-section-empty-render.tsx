/**
 * THE EMPTY STATE, RENDERED.
 *
 * The brief: "If nothing is live right now: don't render an empty box.
 * Show 'Starting soon' with tonight's next events (next 6 hours), and
 * if there are none, hide the section cleanly with no gap in the
 * layout."
 *
 * The rule proves that at a given moment the section has nothing to
 * show (scripts/audit/live-section-states.cjs). This proves what the
 * COMPONENT does with it: the section must not render at all - no
 * heading, no empty box, and no gap where it would have been.
 *
 * The component is rendered on the server, exactly as the page renders
 * it, with the two props emptied.
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import LiveEventsSection from '../../src/components/home/LiveEventsSection';

const empty = renderToStaticMarkup(
  <LiveEventsSection liveEvents={[]} startingSoonEvents={[]} />
);

console.log('');
console.log('='.repeat(78));
console.log('  THE EMPTY STATE, RENDERED');
console.log('='.repeat(78));
console.log(`  the rendered HTML with NOTHING to show: ${empty.length} bytes`);
console.log(`  it is EMPTY                     : ${empty.length === 0}`);
console.log(`  it contains a heading           : ${empty.includes('<h2')}`);
console.log(`  it contains the section         : ${empty.includes('live-events-section')}`);
console.log('');
console.log('  THE VERDICT:');
console.log(
  empty.length === 0
    ? '    the section renders NOTHING. No heading, no empty box, no gap.'
    : `    the section rendered ${empty.length} bytes - the empty state is NOT clean.`
);
console.log('');
