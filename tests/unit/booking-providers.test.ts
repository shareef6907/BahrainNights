/**
 * THE BOOKING PROVIDERS - THE REGISTRY, AND THE FALLBACK.
 *
 * The registry exists because the providers differ in SHAPE, not just
 * in URL:
 *
 *   EAT APP    — the script defines a global, and you call it from the
 *                click handler. Mode: 'click'.
 *   SEVENROOMS — the script is embed.js, and you call
 *                SevenroomsWidget.init({ venueId, triggerId, type }),
 *                which binds itself to an element you give an id to.
 *                Mode: 'register'.
 *
 * The fallback rule applies to EVERY provider: if the script has not
 * loaded or the hook is unavailable, the click falls through to the
 * href and navigates normally.
 *
 * ONLY the Eat App adapter is implemented. SevenRooms is deliberately
 * NOT implemented - there is no SevenRooms venue to test against, and
 * an untested adapter is worse than none. The interface is able to
 * express it, and that is where it stops.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(process.cwd(), 'src');

function read(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

async function loadRegistry() {
  return await import('../../src/lib/booking-providers');
}

/* ── THE REGISTRY ───────────────────────────────────────────────────── */

test('the registry detects the Eat App provider', async () => {
  const { detectProvider } = await loadRegistry();

  assert.equal(
    detectProvider('https://eatapp.co/reserve/bahrain-nights-826bea')?.id,
    'eatapp'
  );
  assert.equal(
    detectProvider('https://www.eatapp.co/reserve/bahrain-nights-826bea')?.id,
    'eatapp'
  );
  assert.equal(
    detectProvider('http://eatapp.co/reserve/bahrain-nights-826bea')?.id,
    'eatapp'
  );
});

test('the registry does NOT detect a provider it has no adapter for', async () => {
  const { detectProvider } = await loadRegistry();

  /* a SevenRooms URL must NOT be claimed by the Eat App adapter */
  assert.equal(
    detectProvider('https://www.sevenrooms.com/venues/abc/reserve'),
    null
  );
  assert.equal(detectProvider('https://www.opentable.com/venue/123'), null);
  assert.equal(detectProvider('https://www.resy.com/cities/ny/venue'), null);
  assert.equal(detectProvider('https://www.zenchef.com/venues/1'), null);
  assert.equal(detectProvider('https://example.com/reserve/x'), null);
  assert.equal(detectProvider(''), null);
  assert.equal(detectProvider(null), null);
  assert.equal(detectProvider(undefined), null);
  assert.equal(detectProvider('not a url'), null);
});

test('ONLY the Eat App adapter is implemented', async () => {
  const { REGISTRY } = await loadRegistry();
  assert.equal(REGISTRY.length, 1, 'exactly one adapter is implemented');
  assert.equal(REGISTRY[0].id, 'eatapp');

  /* and there is no SevenRooms adapter file */
  const files = fs
    .readdirSync(path.join(SRC, 'lib/booking-providers'))
    .filter((f) => f.endsWith('.ts'));
  assert.deepEqual(
    files.sort(),
    ['eatapp.ts', 'index.ts', 'types.ts'],
    'there must be no SevenRooms adapter yet'
  );
});

test('the interface can express BOTH modes', () => {
  const types = read('lib/booking-providers/types.ts');

  /* the two modes */
  assert.match(types, /export type BookingProviderMode = 'click' \| 'register'/);

  /* the handlers */
  assert.match(types, /readonly onClick\?:/);
  assert.match(types, /readonly register\?:/);

  /* and the provider shape */
  assert.match(types, /readonly match: \(url: string\) => boolean/);
  assert.match(types, /readonly scriptSrc: string/);
  assert.match(types, /readonly buildUrl: \(url: string, config: BookingProviderConfig\) => string/);
});

test('the Eat App adapter declares click mode and a script', async () => {
  const { eatappProvider } = await loadRegistry();

  assert.equal(eatappProvider.mode, 'click');
  assert.equal(
    eatappProvider.scriptSrc,
    'https://d183cnjuwjcs99.cloudfront.net/assets/widget/widget-iframe.min.js'
  );
  assert.equal(typeof eatappProvider.onClick, 'function');
  assert.equal(typeof eatappProvider.register, 'undefined');
});

/* ── THE ATTRIBUTION ────────────────────────────────────────────────── */

test('our source is added when the venue has none', async () => {
  const { buildBookingUrl, detectProvider } = await loadRegistry();
  const provider = detectProvider('https://eatapp.co/reserve/bahrain-nights-826bea');
  assert.ok(provider);

  const url = buildBookingUrl(
    provider,
    'https://eatapp.co/reserve/bahrain-nights-826bea'
  );
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('source'), 'bahrainnights');
  assert.equal(parsed.pathname, '/reserve/bahrain-nights-826bea');
});

test("a venue's OWN source is NOT overwritten", async () => {
  const { buildBookingUrl, detectProvider } = await loadRegistry();
  const provider = detectProvider('https://eatapp.co/reserve/venue?source=the-venue');
  assert.ok(provider);

  const url = buildBookingUrl(
    provider,
    'https://eatapp.co/reserve/venue?source=the-venue'
  );
  assert.equal(new URL(url).searchParams.get('source'), 'the-venue');
});

test('the URL is built with URLSearchParams, not concatenation', async () => {
  const { buildBookingUrl, detectProvider } = await loadRegistry();
  const provider = detectProvider('https://eatapp.co/reserve/venue');
  assert.ok(provider);

  const url = buildBookingUrl(
    provider,
    'https://eatapp.co/reserve/venue?table=4&date=2026-12-20'
  );
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('table'), '4');
  assert.equal(parsed.searchParams.get('date'), '2026-12-20');
  assert.ok(parsed.searchParams.get('source'));
});

/* ── THE FALLBACK ───────────────────────────────────────────────────── */

test('the provider is only called when it EXISTS', async () => {
  const { eatappProvider } = await loadRegistry();

  /* no window in node, so the widget is not available */
  assert.equal(eatappProvider.isReady?.(), false);

  /* and the click handler returns false, which means the click falls
     through to the href */
  const element = { tagName: 'A' } as unknown as HTMLElement;
  assert.equal(
    eatappProvider.onClick?.(
      element,
      { nativeEvent: undefined } as unknown as React.MouseEvent<HTMLElement>,
      { bookingUrl: 'https://eatapp.co/reserve/x', source: 'bahrainnights' }
    ),
    false
  );
});

test('the event the provider gets must carry a currentTarget', () => {
  const src = read('lib/booking-providers/eatapp.ts');
  const block = src.slice(src.indexOf('onClick('));

  assert.match(
    block,
    /const nativeEvent = event\.nativeEvent/,
    'the provider must be given the NATIVE event, not the React synthetic one'
  );
  assert.match(
    block,
    /Object\.defineProperty\(eventWithTarget, 'currentTarget'/,
    "the event the widget gets must have its currentTarget set to the anchor"
  );

  /* and the default is stopped AFTER the widget takes the click */
  const applyIndex = block.indexOf('showWidget.apply(element, [eventWithTarget])');
  const preventIndex = block.indexOf('eventWithTarget.preventDefault()');
  assert.ok(applyIndex > 0, 'the widget must be called');
  assert.ok(preventIndex > 0, 'the default must be stopped');
  assert.ok(
    preventIndex > applyIndex,
    'the default must be stopped AFTER the widget takes the click'
  );
});

/* ── THE BUTTON ─────────────────────────────────────────────────────── */

test('the button consumes the REGISTRY and knows no provider', () => {
  const src = read('components/places/BookTableButton.tsx');

  /* it asks the registry */
  assert.match(src, /detectProvider\(/);
  assert.match(src, /buildBookingUrl\(/);

  /*
   * And it does not name any provider IN ITS CODE.
   *
   * The comments mention the providers by name - that is the
   * documentation of what the registry holds, and it is correct there.
   * What must not happen is the CODE branching on a provider, because
   * that is what would have to change for each new one.
   */
  const codeOnly = src
    .split('\n')
    .filter((l) => !l.trim().startsWith('*') && !l.trim().startsWith('//'))
    .join('\n');

  assert.doesNotMatch(codeOnly, /eatapp/i, 'the button code must not name Eat App');
  assert.doesNotMatch(codeOnly, /sevenrooms/i, 'the button code must not name SevenRooms');
  assert.doesNotMatch(
    codeOnly,
    /NEXT_PUBLIC_EATAPP_SOURCE/,
    'the source must come from the registry, not from a provider env var'
  );
});

test('the script is loaded ONLY on a provider venue', () => {
  const src = read('components/places/BookTableButton.tsx');

  assert.match(src, /from 'next\/script'/);
  assert.match(src, /strategy="lazyOnload"/);

  /* the script is behind the early return for a non-provider venue */
  const scriptIndex = src.indexOf('<Script');
  const checkIndex = src.indexOf('if (!provider || !isProvider || !theUrl)');
  assert.ok(scriptIndex > 0, 'the Script element must exist');
  assert.ok(checkIndex > 0, 'the component must have a provider check');
  assert.ok(
    scriptIndex > checkIndex,
    'the Script element must come AFTER the early return'
  );
});

test('BOTH buttons use the shared component', () => {
  for (const rel of [
    'components/places/PlaceActionBar.tsx',
    'components/places/PlaceDetailPageContent.tsx',
  ]) {
    const src = read(rel);
    assert.match(
      src,
      /<BookTableButton/,
      `${rel}: the Book Table button must use the shared component`
    );
    assert.match(src, /import BookTableButton from '\.\/BookTableButton'/);
  }
});

test('the globals are declared once, with no `as any`', () => {
  const types = read('types/booking-providers.ts');
  assert.match(types, /declare global/);
  assert.match(types, /eatapp_ShowWidget\?:/);

  /* and SevenRooms' global is declared for the future adapter */
  assert.match(types, /SevenroomsWidget\?:/);

  for (const rel of [
    'components/places/BookTableButton.tsx',
    'lib/booking-providers/eatapp.ts',
    'lib/booking-providers/index.ts',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(
      src,
      /\(window as any\)/,
      `${rel}: the globals must not be reached for with "as any"`
    );
  }
});
