/**
 * THE TRANSFORMS, WITH BOUNDED CONCURRENCY.
 *
 * THE PROBLEM
 * -----------
 * The transform uploads the flyer to our own S3 bucket, so it does two
 * network round trips per event: a download from the source's CDN and
 * a PUT to our bucket.
 *
 * The transforms used to run all at once:
 *
 *     const dbEvents = await Promise.all(apiEvents.map(transformEvent));
 *
 * For the Bahrain sync that is 65 events, and for the international
 * sync it is 615. So the runner opened 615 simultaneous downloads AND
 * 615 simultaneous S3 PUTs at the same moment. The connection pool was
 * swamped and every one of them timed out:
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
 * the sync still "succeeded" - with 0 errors and every flyer still hot
 * linked. Nothing was broken, and nothing was fixed either.
 *
 * THE FIX
 * -------
 * A small worker pool. The transforms run a few at a time, so the
 * pool is never swamped and each request has the connection to itself.
 *
 * The order of the results is the order of the input, because the
 * pool writes each result back into its own slot.
 */

/**
 * Run an async mapper over a list, with a bounded number in flight.
 *
 * The results come back in the SAME order as the input.
 */
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  };

  const workers: Array<Promise<void>> = [];
  const count = Math.max(1, Math.min(limit, items.length));
  for (let i = 0; i < count; i++) {
    workers.push(worker());
  }

  await Promise.all(workers);
  return results;
}

/**
 * HOW MANY AT A TIME.
 *
 * Eight. Each transform does a download and a PUT, so sixteen sockets
 * at once is plenty for the connection pool, and the run stays
 * polite to the source's CDN.
 */
export const FLYER_UPLOAD_CONCURRENCY = 8;
