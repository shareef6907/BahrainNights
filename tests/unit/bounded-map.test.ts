/**
 * THE BOUNDED MAP.
 *
 * THE DEFECT THIS PREVENTS
 * ------------------------
 * The Platinumlist sync uploads each event's flyer to our own S3
 * bucket, so every transform does two network round trips: a download
 * from the source's CDN and a PUT to our bucket.
 *
 * The transforms used to run all at once:
 *
 *     await Promise.all(apiEvents.map(transformEvent));
 *
 * That is 65 events for the Bahrain sync and 615 for the international
 * one, so the runner opened 615 simultaneous downloads AND 615
 * simultaneous PUTs. The connection pool was swamped and every one
 * timed out:
 *
 *     [flyer] the upload failed for ...: TimeoutError
 *
 * 485 of them, in the same few milliseconds:
 *
 *     12:15:02.8359169
 *     12:15:02.8368913
 *     12:15:02.8394269
 *
 * And because the uploader falls back to the source URL on failure,
 * the sync still reported SUCCESS - with every flyer still hot linked.
 * Nothing broke, and nothing was fixed either.
 *
 * RUN IT
 * ------
 *     npx tsx --test tests/unit/bounded-map.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  mapWithConcurrency,
  FLYER_UPLOAD_CONCURRENCY,
} from '../../scripts/platinumlist-api/bounded-map';

test('the results come back in the order of the input', async () => {
  const input = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const out = await mapWithConcurrency(input, 3, async (n) => n * 2);
  assert.deepEqual(out, [2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
});

test('no more than the limit run at the same time', async () => {
  let inFlight = 0;
  let peak = 0;

  await mapWithConcurrency(Array.from({ length: 50 }, (_, i) => i), 8, async () => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise((r) => setTimeout(r, 5));
    inFlight--;
  });

  assert.ok(peak <= 8, `the peak was ${peak}, which must not exceed 8`);
  assert.ok(peak > 1, `the peak was ${peak}, so nothing ran in parallel`);
});

test('every item is processed exactly once', async () => {
  const seen: number[] = [];
  await mapWithConcurrency(Array.from({ length: 100 }, (_, i) => i), 8, async (n) => {
    seen.push(n);
  });
  assert.equal(seen.length, 100);
  assert.equal(new Set(seen).size, 100);
});

test('a slow item does not stop the others', async () => {
  const out = await mapWithConcurrency([1, 2, 3], 3, async (n) => {
    if (n === 1) await new Promise((r) => setTimeout(r, 120));
    return n;
  });
  assert.deepEqual(out, [1, 2, 3]);
});

test('an empty list is fine', async () => {
  const out = await mapWithConcurrency([], 8, async (n) => n);
  assert.deepEqual(out, []);
});

test('a list shorter than the limit still works', async () => {
  const out = await mapWithConcurrency([1, 2], 8, async (n) => n + 1);
  assert.deepEqual(out, [2, 3]);
});

test('the concurrency limit is a small, polite number', async () => {
  // Each transform does a download AND a PUT. A limit of 8 is sixteen
  // sockets at once - enough to be quick, few enough that the pool is
  // not swamped and the source's CDN is not hammered.
  assert.ok(FLYER_UPLOAD_CONCURRENCY >= 2);
  assert.ok(FLYER_UPLOAD_CONCURRENCY <= 16);
});
