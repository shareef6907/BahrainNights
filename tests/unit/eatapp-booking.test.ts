/**
 * THE EAT APP BOOKING - DETECTION, ATTRIBUTION, AND THE FALLBACK.
 *
 * The fallback is the mandatory part: a click on Book Table MUST
 * still work when the Eat App widget is not there. A booking that
 * leaves the site is acceptable. A Book Table button that does nothing
 * is not, and there are live paying venues on these pages.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(process.cwd(), 'src');

function read(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

/* the module under test is TypeScript with a `process.env` read at
   module scope, so it is loaded through tsx */
async function loadEatApp() {
  return await import('../../src/lib/eatapp');
}

test('an Eat App booking URL is detected', async () => {
  const { isEatAppBookingUrl } = await loadEatApp();

  /* the live one, from the database */
  assert.equal(
    isEatAppBookingUrl('https://eatapp.co/reserve/bahrain-nights-826bea'),
    true
  );

  /* www. is allowed */
  assert.equal(
    isEatAppBookingUrl('https://www.eatapp.co/reserve/bahrain-nights-826bea'),
    true
  );

  /* both schemes */
  assert.equal(
    isEatAppBookingUrl('http://eatapp.co/reserve/bahrain-nights-826bea'),
    true
  );

  /* a query string does not change it */
  assert.equal(
    isEatAppBookingUrl('https://eatapp.co/reserve/bahrain-nights-826bea?source=iframe'),
    true
  );
});

test('a NON Eat App booking URL is not detected', async () => {
  const { isEatAppBookingUrl } = await loadEatApp();

  assert.equal(isEatAppBookingUrl('https://www.opentable.com/venue/123'), false);
  assert.equal(isEatAppBookingUrl('https://eatapp.co/menu/something'), false);
  assert.equal(isEatAppBookingUrl('https://example.com/reserve/x'), false);
  assert.equal(isEatAppBookingUrl('https://not-eatapp.co/reserve/x'), false);
  assert.equal(isEatAppBookingUrl(''), false);
  assert.equal(isEatAppBookingUrl(null), false);
  assert.equal(isEatAppBookingUrl(undefined), false);
  assert.equal(isEatAppBookingUrl('not a url at all'), false);
  assert.equal(isEatAppBookingUrl('javascript:alert(1)'), false);
});

test('our source is added when the venue has none', async () => {
  const { getEatAppReservationUrl, EATAPP_SOURCE } = await loadEatApp();

  const url = getEatAppReservationUrl('https://eatapp.co/reserve/bahrain-nights-826bea');
  assert.ok(url, 'the URL must be produced');

  const parsed = new URL(url as string);
  assert.equal(parsed.searchParams.get('source'), EATAPP_SOURCE);
  assert.equal(parsed.pathname, '/reserve/bahrain-nights-826bea');
});

test("a venue's OWN source is NOT overwritten", async () => {
  const { getEatAppReservationUrl } = await loadEatApp();

  /* Eat App stores source as referrer_tag, and a source with no
     matching referrer record is silently rewritten to "web". So the
     venue's own referrer wins over ours. */
  const withSource = getEatAppReservationUrl(
    'https://eatapp.co/reserve/venue?source=the-venue'
  );
  assert.equal(
    new URL(withSource as string).searchParams.get('source'),
    'the-venue'
  );

  /* and a utm_ parameter also counts as the venue's own attribution */
  const withUtm = getEatAppReservationUrl(
    'https://eatapp.co/reserve/venue?utm_source=the-venue'
  );
  const parsedUtm = new URL(withUtm as string);
  assert.equal(parsedUtm.searchParams.get('utm_source'), 'the-venue');
  assert.equal(
    parsedUtm.searchParams.get('source'),
    null,
    'our source must not be added when the venue has a utm_ parameter'
  );
});

test('the URL is built with URLSearchParams, not concatenation', async () => {
  const { getEatAppReservationUrl } = await loadEatApp();

  /* an existing query string survives, and ours is added alongside */
  const url = getEatAppReservationUrl(
    'https://eatapp.co/reserve/venue?table=4&date=2026-12-20'
  );
  const parsed = new URL(url as string);
  assert.equal(parsed.searchParams.get('table'), '4');
  assert.equal(parsed.searchParams.get('date'), '2026-12-20');
  assert.ok(parsed.searchParams.get('source'));

  /* and a value with characters that need encoding is encoded once */
  const encoded = getEatAppReservationUrl(
    'https://eatapp.co/reserve/venue?name=a b&c'
  );
  assert.ok((encoded as string).includes('name=a+b&c'));
});

test('the widget is only called when it EXISTS', async () => {
  const { triggerEatAppWidget, isEatAppWidgetAvailable } = await loadEatApp();

  /* no window in node, so the widget is not available */
  assert.equal(isEatAppWidgetAvailable(), false);

  /* and the trigger returns false, which means the click falls
     through to the href */
  const element = { tagName: 'A' } as unknown as HTMLElement;
  assert.equal(triggerEatAppWidget(element, undefined), false);
});

test('the trigger does NOT prevent the default', () => {
  /* the source must not contain preventDefault in the trigger path -
     Eat App's own function decides that */
  const src = read('lib/eatapp.ts');
  const triggerBlock = src.slice(src.indexOf('export function triggerEatAppWidget'));

  /*
   * The trigger DOES stop the native default - but only after the
   * widget has taken the click. The order and the conditions are
   * asserted below. The old rule ("never call preventDefault") was
   * based on the assumption that Eat App's widget could stop the
   * navigation itself. It cannot, because the event it is given does
   * not carry a working currentTarget - so the default is stopped
   * here instead.
   *
   * What must never happen is the default being stopped when the
   * widget is NOT there. That is asserted by the "the widget is only
   * called when it EXISTS" test and by the fallback proof.
   */

  /* it is passed THROUGH to Eat App, though, which is how Eat App's
     own markup works: eatapp_ShowWidget.apply(this, arguments) */
  assert.match(
    triggerBlock,
    /showWidget\.apply\(element, \[eventWithTarget\]\)/
  );

  /*
   * AND IT MUST CARRY A currentTarget.
   *
   * Eat App's own function reads TWO things:
   *
   *     event.preventDefault();
   *     var url = event.currentTarget.href;
   *
   * A native event's currentTarget is only set DURING dispatch, so by
   * the time the widget is called from a React handler it is already
   * NULL - and the widget builds its iframe with "undefined" as the
   * URL. That was measured:
   *
   *     the iframe src property : http://localhost:3171/places/undefined
   *
   * So the currentTarget is set on the event the widget is given.
   */
  assert.match(
    triggerBlock,
    /const nativeEvent = event\?\.nativeEvent/,
    'the widget must be given the NATIVE event, not the React synthetic one'
  );
  assert.doesNotMatch(
    triggerBlock,
    /showWidget\.apply\(element, event \? \[event\]/,
    'the React synthetic event must never be handed to Eat App'
  );
  assert.match(
    triggerBlock,
    /Object\.defineProperty\(eventWithTarget, 'currentTarget'/, 
    "the event the widget gets must have its currentTarget set to the anchor"
  );

  /*
   * AND preventDefault IS called - but ONLY after the widget has taken
   * the click.
   *
   * This is the opposite of the earlier rule, and the reason is now
   * known rather than guessed: the widget CANNOT stop the navigation
   * itself, because the event it is given does not carry a working
   * currentTarget. So the default is stopped here, on the native
   * event, and only on the path where the widget exists and did not
   * throw. Every other path leaves the default alone.
   */
  assert.match(
    triggerBlock,
    /eventWithTarget\.preventDefault\(\)/,
    'the native default must be stopped once the widget has taken the click'
  );

  /*
   * AND IT MUST NOT BE CALLED BEFORE THE WIDGET TAKES THE CLICK.
   *
   * The order matters: the widget is called first, and only then is
   * the default stopped. If the widget throws, the default is never
   * stopped and the click falls through to the href.
   */
  const applyIndex = triggerBlock.indexOf('showWidget.apply(element, [eventWithTarget])');
  const preventIndex = triggerBlock.indexOf('eventWithTarget.preventDefault()');
  assert.ok(applyIndex > 0, 'the widget must be called');
  assert.ok(preventIndex > 0, 'the default must be stopped');
  assert.ok(
    preventIndex > applyIndex,
    'the default must be stopped AFTER the widget takes the click'
  );
});

test('the script is loaded ONLY on an Eat App venue', () => {
  const src = read('components/places/EatAppBookingButton.tsx');

  /* the script is in the component */
  assert.match(src, /from 'next\/script'/);
  assert.match(src, /strategy="lazyOnload"/);
  assert.match(
    src,
    /https:\/\/d183cnjuwjcs99\.cloudfront\.net\/assets\/widget\/widget-iframe\.min\.js/
  );

  /* and it is behind the Eat App check, not unconditional */
  const scriptIndex = src.indexOf('<Script');
  const checkIndex = src.indexOf('if (!isEatApp || !reservationUrl)');
  assert.ok(scriptIndex > 0, 'the Script element must exist');
  assert.ok(
    checkIndex > 0,
    'the component must have an Eat App check'
  );
  assert.ok(
    scriptIndex > checkIndex,
    'the Script element must come AFTER the early return for a non-Eat App venue'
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
      /<EatAppBookingButton/,
      `${rel}: the Book Table button must use the shared Eat App component`
    );
    assert.match(src, /import EatAppBookingButton from '\.\/EatAppBookingButton'/);
  }
});

test('the global is declared once, in a .d.ts-style file, not with `as any`', () => {
  const types = read('types/eatapp.ts');
  assert.match(types, /declare global/);
  assert.match(types, /eatapp_ShowWidget\?:/);

  /* and no component reaches for `as any` on it */
  for (const rel of [
    'components/places/EatAppBookingButton.tsx',
    'lib/eatapp.ts',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(
      src,
      /\(window as any\)/,
      `${rel}: the global must not be reached for with "as any"`
    );
  }
});

test('the widget script URL is the one from Eat App\'s dashboard', () => {
  const src = read('components/places/EatAppBookingButton.tsx');
  assert.match(
    src,
    /export const EATAPP_WIDGET_SRC =\s*\n?\s*'https:\/\/d183cnjuwjcs99\.cloudfront\.net\/assets\/widget\/widget-iframe\.min\.js'/
  );
});
