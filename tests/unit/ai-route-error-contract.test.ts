/**
 * THE AI ROUTE - THE ERROR CONTRACT.
 *
 * The route used to return a flat 429 "API quota exceeded. Please try
 * again later." for EVERYTHING Google refused. That was wrong twice
 * over:
 *
 * 1. IT MASKED THE REAL STATUS. Google returns HTTP 402
 *    RESOURCE_EXHAUSTED with "Your prepayment credits are depleted" -
 *    a BILLING problem that no amount of waiting fixes. The route
 *    reported it as a 429 rate limit, which tells the operator to wait.
 *    Waiting is exactly what does not work.
 *
 * 2. IT WAS NOT PERSISTENT. A 429 with "please try again later" reads
 *    as a transient blip. The account had been empty for days.
 *
 * So: the real status is passed through, the reason is named, and the
 * model is reported.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(process.cwd(), 'src');

function read(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

test('the route passes the REAL status through', () => {
  const src = read('app/api/ai/generate-description/route.ts');

  /* the status Google sent is read off the error */
  assert.match(src, /'status' in error/);
  assert.match(src, /theStatus/);

  /* and the billing case returns 402, not 429 */
  assert.match(src, /theStatus === 402/);
  assert.match(src, /\{ status: 402 \}/);
  assert.match(src, /prepayment credits are depleted/);

  /* and the reason is named */
  assert.match(src, /theReason: 'billing'/);
  assert.match(src, /theReason: 'rate_limit'/);
  assert.match(src, /theReason: 'model_not_found'/);
  assert.match(src, /theReason: 'unknown'/);
});

test('the error message is PERSISTENT, not "try again later"', () => {
  const src = read('app/api/ai/generate-description/route.ts');

  /* the billing message says what to do, and does not pretend it is
     transient */
  assert.match(src, /has no prepaid credit left/);
  assert.match(src, /needs a top-up/);

  /* the old flat message is gone */
  assert.doesNotMatch(
    src,
    /'API quota exceeded\. Please try again later\.'/,
    'the flat masked message must be gone'
  );

  /* and the unknown case includes the raw message */
  assert.match(src, /The AI service failed: \$\{error\.message\}/);
});

test('the model is the CURRENT Flash, and it is reported', () => {
  const route = read('app/api/ai/generate-description/route.ts');
  const service = read('lib/services/gemini.ts');

  /* the current Flash, not the retired experimental one */
  assert.match(route, /const GEMINI_MODEL = process\.env\.GEMINI_MODEL \|\| 'gemini-2\.5-flash'/);
  assert.match(service, /const GEMINI_MODEL = process\.env\.GEMINI_MODEL \|\| 'gemini-2\.5-flash'/);

  /* the retired experimental model is gone from the service URL */
  assert.doesNotMatch(service, /flash-exp:generateContent/);

  /* and the model is reported back, so the operator can see which one
     was used */
  assert.match(route, /model: GEMINI_MODEL/);
  assert.match(route, /theModel: GEMINI_MODEL/);
});
