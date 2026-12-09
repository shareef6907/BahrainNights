/**
 * THE STALE SOURCE URL.
 *
 * THE DEFECT THIS PREVENTS
 * ------------------------
 * Platinumlist does not always give an event a URL of its own. When an
 * event is renamed, the old listing's URL is pointed at the NEW event,
 * and the old event keeps the URL it had in our database until we sync.
 *
 * That produced this on 8 December 2026:
 *
 *   our row 109782   source_url = .../event-tickets/kpw-underground
 *                    "KPW Underground 11 in Bahrain", 13 Nov, already
 *                    finished, correctly hidden
 *
 *   the API's 110247 source_url = .../event-tickets/kpw-underground
 *                    "KPW Great National Bash in Bahrain", 31 Dec, on
 *                    sale
 *
 * So when the sync wrote 110247 it hit:
 *
 *   duplicate key value violates unique constraint "events_source_url_unique"
 *
 * and the event never reached the site. 44 Bahrain events were missing
 * from the site because of it.
 *
 * THE RULE
 * --------
 * The URL belongs to the event that currently OWNS it upstream. So when
 * a row's source_url is now held by a DIFFERENT source_event_id:
 *
 *   - if the other row is FINISHED, its URL is cleared. It keeps its
 *     page - it is hidden and inactive - but it no longer claims a URL
 *     that belongs to somebody else.
 *   - if the other row is still UPCOMING, it is left alone and the
 *     conflict is reported. Two live events cannot share one URL, and
 *     which of them the organiser means is not ours to guess.
 *
 * RUN IT
 * ------
 *     npx tsx --test tests/unit/stale-source-url.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { releaseStaleSourceUrl } from '../../src/lib/events/release-stale-source-url';

/** A stand-in for the Supabase client, recording what was written. */
function fakeSupabase(rows: Array<Record<string, any>>) {
  const writes: Array<{ id: string; patch: Record<string, any> }> = [];
  return {
    writes,
    client: {
      from: () => {
        // PostgREST: `.neq('id', null)` becomes `id=neq.null`, which
        // matches NOTHING. The fake models that, so the bug is
        // reproducible here rather than only on the real database.
        // `excluded` is undefined until neq() is actually called.
        // PostgREST: `.neq('id', null)` becomes `id=neq.null`, which
        // matches NOTHING. The fake models that, so the bug is
        // reproducible here rather than only on the real database.
        let excluded: string | null | undefined;
        const builder: any = {
          eq: () => builder,
          neq: (_col: string, value: string | null) => {
            excluded = value;
            return builder;
          },
          limit: async () => ({
            data:
              excluded === undefined
                ? rows
                : excluded === null
                ? []
                : rows.filter((r) => r.id !== excluded),
            error: null,
          }),
        };
        return {
          select: () => builder,
          update: (patch: Record<string, any>) => ({
            eq: async (_col: string, id: string) => {
              writes.push({ id, patch });
              return { error: null };
            },
          }),
        };
      },
    } as any,
  };
}

const TODAY = '2026-12-08';

test('a FINISHED row gives up a URL that the source has given to somebody else', async () => {
  const { client, writes } = fakeSupabase([
    {
      id: 'stale-row',
      source_event_id: '109782',
      start_date: '2026-11-13',
      end_date: '2026-11-13',
      status: 'draft',
      is_hidden: true,
      is_active: false,
    },
  ]);

  const result = await releaseStaleSourceUrl(
    client,
    'https://manama.platinumlist.net/bhd/event-tickets/kpw-underground',
    'our-row',
    TODAY
  );

  assert.equal(result.releasedId, 'stale-row');
  assert.equal(result.blockedBy, null);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].id, 'stale-row');
  assert.equal(writes[0].patch.source_url, null, 'the URL is cleared');
});

test('a row that is still UPCOMING keeps its URL and blocks the write', async () => {
  const { client, writes } = fakeSupabase([
    {
      id: 'live-row',
      source_event_id: '108967',
      start_date: '2026-11-13',
      end_date: '2026-12-26',
      status: 'published',
      is_hidden: false,
      is_active: true,
    },
  ]);

  const result = await releaseStaleSourceUrl(
    client,
    'https://manama.platinumlist.net/bhd/event-tickets/some-url',
    'our-row',
    TODAY
  );

  assert.equal(result.releasedId, null);
  assert.equal(result.blockedBy, 'live-row');
  assert.equal(writes.length, 0, 'nothing is written');
});

test('nothing happens when no other row holds the URL', async () => {
  const { client, writes } = fakeSupabase([]);
  const result = await releaseStaleSourceUrl(
    client,
    'https://manama.platinumlist.net/bhd/event-tickets/some-url',
    'our-row',
    TODAY
  );
  assert.equal(result.releasedId, null);
  assert.equal(result.blockedBy, null);
  assert.equal(writes.length, 0);
});

test('nothing happens when there is no URL', async () => {
  const { client, writes } = fakeSupabase([
    {
      id: 'other',
      source_event_id: '1',
      start_date: '2026-01-01',
      end_date: '2026-01-01',
    },
  ]);
  assert.equal((await releaseStaleSourceUrl(client, null, 'our-row', TODAY)).releasedId, null);
  assert.equal(writes.length, 0);
});

test('no row of ours is the INSERT path, not a do-nothing', async () => {
  /*
   * A null ourEventId means there is no row of ours yet - which is the
   * INSERT path, and the path where the URL collides with a finished
   * holder. It must NOT short-circuit.
   *
   * The holder below is FINISHED, so it gives the URL up.
   */
  const { client, writes } = fakeSupabase([
    {
      id: 'finished-holder',
      source_event_id: '1',
      start_date: '2026-01-01',
      end_date: '2026-01-01',
    },
  ]);
  const result = await releaseStaleSourceUrl(client, 'https://example.com/x', null, TODAY);
  assert.equal(result.releasedId, 'finished-holder');
  assert.equal(writes.length, 1);
});

test('the INSERT path finds the holder, because there is no row of ours yet', async () => {
  /*
   * THE CASE THAT BROKE.
   *
   * On the insert path there is no row of ours, so ourEventId is null.
   * The exclusion used to be `.neq('id', ourEventId)`, and in PostgREST
   * `.neq('id', null)` becomes `id=neq.null` - which matches NOTHING.
   * So the release found no holder, did nothing, and every insert on a
   * recycled URL failed on the unique constraint.
   *
   * The fake client below models that: a neq against null matches
   * nothing, exactly as PostgREST does.
   */
  const { client, writes } = fakeSupabase([
    {
      id: 'stale-row',
      source_event_id: '109582',
      start_date: '2026-06-06',
      end_date: '2026-11-19',
      status: 'published',
      is_hidden: false,
      is_active: true,
    },
  ]);

  // no row of ours: the INSERT path
  const result = await releaseStaleSourceUrl(
    client,
    'https://jeddah.platinumlist.net/sar/event-tickets/safana-show-in-jeddah',
    null,
    TODAY
  );

  assert.equal(result.releasedId, 'stale-row', 'the holder IS found');
  assert.equal(writes.length, 1, 'and the URL IS cleared');
});

test('a row that ends TODAY has not finished and keeps its URL', async () => {
  const { client, writes } = fakeSupabase([
    {
      id: 'ends-today',
      source_event_id: '2',
      start_date: '2026-12-08',
      end_date: '2026-12-08',
      status: 'published',
      is_hidden: false,
      is_active: true,
    },
  ]);
  const result = await releaseStaleSourceUrl(client, 'https://example.com/x', 'our-row', TODAY);
  assert.equal(result.releasedId, null);
  assert.equal(result.blockedBy, 'ends-today');
  assert.equal(writes.length, 0);
});
