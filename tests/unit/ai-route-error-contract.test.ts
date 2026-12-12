/**
 * THE AI MODEL AND ITS FAILURE CONTRACT.
 *
 * A retired model cost us a full day, because the route caught the
 * error on message SUBSTRINGS:
 *
 *   - the SDK's message says "404 Not Found" - capital N, capital F -
 *     so the lowercase 'not found' test never matched it
 *   - and the word "rate" IS inside "flash:geneRATEContent:" in the
 *     URL the SDK puts in the message, so the RATE LIMIT branch
 *     caught it - and said "wait a minute", for a day
 *
 * So:
 *
 *   1. The failure is keyed off the NUMERIC STATUS, never a
 *      substring.
 *   2. A 404 is its own case, and the message says the model needs
 *      updating.
 *   3. The model is PINNED and it is a model this project can call.
 *   4. The token budget covers the model's THINKING, and a truncated
 *      answer is a failure, not a short description.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(process.cwd(), 'src');

function read(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

const ROUTE = 'app/api/ai/generate-description/route.ts';
const SERVICE = 'lib/services/gemini.ts';
const MODEL_MODULE = 'lib/gemini-model.ts';

test('the model is PINNED, and it is not an alias', () => {
  const model = read(MODEL_MODULE);

  /* gemini-3.5-flash, NOT the lite version, NOT an alias */
  assert.match(
    model,
    /GEMINI_MODEL = process\.env\.GEMINI_MODEL \|\| 'gemini-3\.5-flash'/,
    'the model must be gemini-3.5-flash'
  );

  /* NOT the lite version - it is tuned for cost and latency, and
     this endpoint writes descriptions clients read */
  assert.doesNotMatch(
    model,
    /'gemini-3\.5-flash-lite'/,
    'the lite model must not be the default'
  );

  /* NOT an alias that moves under us */
  assert.doesNotMatch(
    model,
    /'gemini-flash-latest'/,
    'an alias that moves under us must not be the default'
  );

  /* and the retired model must be gone from everywhere */
  for (const rel of [ROUTE, SERVICE, MODEL_MODULE]) {
    const src = read(rel);
    assert.doesNotMatch(
      src,
      /'gemini-2\.5-flash'/,
      `${rel}: the retired model must not be referenced`
    );
  }
});

test('the failure is keyed off the NUMERIC STATUS', () => {
  const route = read(ROUTE);

  /* the status is read from the error */
  assert.match(route, /getGoogleStatus\(error\)/);

  /* and each branch tests a NUMBER */
  assert.match(route, /theStatus === 401/);
  assert.match(route, /theStatus === 402/);
  assert.match(route, /theStatus === 404/);
  assert.match(route, /theStatus === 429/);

  /*
   * And the rate limit is ONLY a 429.
   *
   * The check is on the CODE lines only - the comment in the route
   * explains why the substring match was removed, and it legitimately
   * quotes `includes('rate')`.
   */
  const theCode = route
    .split('\n')
    .filter((l) => !l.trim().startsWith('*') && !l.trim().startsWith('//'))
    .join('\n');

  assert.doesNotMatch(
    theCode,
    /includes\('rate'\)/,
    "the message must never decide that something is a rate limit - 'rate' is inside 'generateContent'"
  );
  assert.doesNotMatch(theCode, /includes\('quota'\)/);
});

test('a 404 says the model needs updating', () => {
  const route = read(ROUTE);

  /* its own case */
  assert.match(route, /theReason: 'model_not_found'/);

  /* and the message is actionable, not generic */
  assert.match(route, /is no longer available and needs updating/);
  assert.match(route, /Set GEMINI_MODEL/);
  assert.match(route, /theModel: GEMINI_MODEL/);
});

test('the token budget covers the model THINKING', () => {
  const model = read(MODEL_MODULE);

  /*
   * The model spends 478-816 tokens thinking before it answers, so a
   * 500-token budget produced a description cut off mid-sentence. The
   * budget is 1000, the smallest one measured to finish properly.
   */
  assert.ok(
    /GEMINI_MAX_OUTPUT_TOKENS/.test(model) &&
      /1000/.test(model),
    'the budget must be at least 1000'
  );
  assert.match(model, /maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS/);
});

test('a TRUNCATED answer is a failure, not a short description', () => {
  const route = read(ROUTE);
  const service = read(SERVICE);
  const model = read(MODEL_MODULE);

  /* the helper exists and is used */
  assert.match(model, /export function isTruncated/);
  assert.match(route, /isTruncated\(theFinishReason\)/);
  assert.match(service, /isTruncated\(theFinishReason\)/);

  /* and it is reported as its own reason */
  assert.match(route, /theReason: 'truncated'/);
});

test('the route and the service SHARE the model and the budget', () => {
  const route = read(ROUTE);
  const service = read(SERVICE);

  /* neither declares its own model any more */
  assert.doesNotMatch(route, /GEMINI_MODEL = process\.env/);
  assert.doesNotMatch(service, /GEMINI_MODEL = process\.env/);

  /* both import the shared one */
  for (const rel of [ROUTE, SERVICE]) {
    const src = read(rel);
    assert.match(src, /from '@\/lib\/gemini-model'/);
    assert.match(src, /GEMINI_GENERATION_CONFIG/);
  }
});

test('the OLD flat masked message is gone', () => {
  const route = read(ROUTE);
  assert.doesNotMatch(
    route,
    /'API quota exceeded\. Please try again later\.'/,
    'the flat masked message must be gone'
  );
});
