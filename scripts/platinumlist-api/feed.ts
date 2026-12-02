import type { ApiResponse, PlatinumlistEvent } from './types.js';
import { fetchFromPlatinumlist, log, sleep } from './utils.js';

/**
 * Shared, single-pass fetch of the Platinumlist event feed.
 *
 * WHY THIS EXISTS
 * ---------------
 * The three sync phases (Bahrain events, Bahrain attractions, international
 * events) all read the SAME endpoint with the SAME query string:
 *
 *   /events?page=N&per_page=50&scope=affiliate.show.events&include=price
 *
 * Each phase used to walk that feed independently, so one sync run issued
 * 32 x 3 = 96 requests for what is really one feed. At the ~17s per page the
 * API actually takes, that is roughly 29 minutes of fetching on its own --
 * which is what pushed the 4-hourly workflow into its 30 minute timeout
 * wall (run 46230783899 was cancelled mid-pagination).
 *
 * This module fetches the feed ONCE and hands the same array to all three
 * phases. The per-phase filters are applied to that array afterwards, so the
 * rows each phase upserts are byte-for-byte the same rows it produced
 * before -- only the number of HTTP round-trips changes.
 *
 * The feed is NOT capped at a fixed page count. The end of the feed is
 * decided by the API's own pagination metadata, because the feed is ordered
 * oldest-first and a fixed cap would silently drop the newest events.
 */

// The Platinumlist API ignores `per_page` above 100 and serves at most 100
// rows per page. Asking for 100 halves the round-trip count versus 50.
const PER_PAGE = 100;

// Runaway guard only. The real end of the feed is decided by the API's own
// pagination metadata below -- NEVER by a hardcoded page count. A fixed cap
// silently truncates the feed the moment it grows, and because the feed is
// ordered oldest-first, the events that get dropped are the newest ones.
const MAX_PAGES = 2000; // runaway guard, not a page count

// A single flaky page must not fail the whole sync, but a persistently
// failing page must NOT be mistaken for the end of the feed.
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 2000;

let feedPromise: Promise<PlatinumlistEvent[]> | null = null;

/**
 * Fetch the full Platinumlist feed once per process and memoise it.
 *
 * All three sync phases call this, so within one `index.ts` run the feed is
 * fetched a single time and shared.
 */
export async function fetchPlatinumlistFeed(): Promise<PlatinumlistEvent[]> {
  if (!feedPromise) {
    feedPromise = fetchFeed().catch((error) => {
      // Do not memoise a failure -- a later attempt should be able to retry.
      feedPromise = null;
      throw error;
    });
  }
  return feedPromise;
}

/**
 * Walk the feed page by page until the API's own pagination metadata says
 * we have reached the end.
 */
async function fetchFeed(): Promise<PlatinumlistEvent[]> {
  const all: PlatinumlistEvent[] = [];
  let page = 1;
  let hasMore = true;

  while (hasMore && page <= MAX_PAGES) {
    log(`Fetching feed page ${page}...`);

    const response = await fetchPageWithRetry(page);

    if (!response.data || response.data.length === 0) {
      // A genuinely empty page is the end of the feed.
      hasMore = false;
      break;
    }

    all.push(...response.data);

    // Check pagination
    if (response.meta?.pagination) {
      hasMore = page < response.meta.pagination.total_pages;
    } else {
      hasMore = response.data.length === PER_PAGE;
    }

    page++;
    await sleep(300); // Rate limiting
  }

  log(`Fetched ${all.length} rows from the Platinumlist feed`, 'success');
  return all;
}

/**
 * Fetch a single page, retrying transient failures.
 *
 * A failed request is NOT treated as the end of the feed. Treating it as the
 * end is what turns one flaky page into a silently truncated feed, and
 * because the feed is ordered oldest-first the truncated rows are always the
 * newest ones. If a page cannot be read after MAX_ATTEMPTS the sync fails
 * loudly instead.
 */
async function fetchPageWithRetry(
  page: number
): Promise<ApiResponse<PlatinumlistEvent>> {
  let lastError = 'unknown error';

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const response = await fetchFromPlatinumlist<ApiResponse<PlatinumlistEvent>>(
      `/events?page=${page}&per_page=${PER_PAGE}`
    );

    // `response.data` is present-but-empty for a real empty page; a null
    // response means the request itself failed.
    if (response && response.data) {
      return response;
    }

    lastError = response ? 'response contained no data array' : 'request failed';
    log(
      `Feed page ${page} attempt ${attempt}/${MAX_ATTEMPTS} failed (${lastError}), retrying...`,
      'warn'
    );
    await sleep(RETRY_DELAY_MS * attempt);
  }

  throw new Error(
    `Platinumlist feed page ${page} failed after ${MAX_ATTEMPTS} attempts (${lastError}). ` +
      'Aborting rather than syncing a truncated feed.'
  );
}
