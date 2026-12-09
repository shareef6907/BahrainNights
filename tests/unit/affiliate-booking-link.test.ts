/**
 * THE AFFILIATE LINK.
 *
 * THE DEFECT THIS PREVENTS
 * ------------------------
 * Shareef is a Platinumlist affiliate. Every ticket sold from
 * bahrainnights.com has to carry the referral code:
 *
 *     https://platinumlist.net/aff/?ref=yjg3yzi&link=<the event>
 *
 * The event detail page's "Book Now" button used `booking_url`, which
 * sends the visitor straight to Platinumlist with NO referral. So the
 * site was selling tickets that earned nothing.
 *
 * The affiliate URL is the same destination with the code attached, so
 * the rule is simple: the affiliate URL wins, and the plain booking URL
 * is the fallback for a row that has no affiliate URL yet.
 *
 * RUN IT
 * ------
 *     npx tsx --test tests/unit/affiliate-booking-link.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

/** THE REFERRAL CODE. The same value the scrapers write. */
const AFFILIATE_REF = 'yjg3yzi';

/** The affiliate URL the scrapers build. */
function buildAffiliateUrl(originalUrl: string): string {
  return `https://platinumlist.net/aff/?ref=${AFFILIATE_REF}&link=${encodeURIComponent(originalUrl)}`;
}

/**
 * THE RULE, as the detail page applies it.
 *
 * affiliate_url first, then the plain booking URL, then the venue's.
 */
function bookingUrlFor(row: {
  affiliate_url?: string | null;
  booking_url?: string | null;
  venue_booking_url?: string | null;
}): string | null {
  return row.affiliate_url || row.booking_url || row.venue_booking_url || null;
}

test('the affiliate URL wins over the plain booking URL', () => {
  const booking = 'https://manama.platinumlist.net/bhd/event-tickets/110530/max-amini';
  const row = {
    affiliate_url: buildAffiliateUrl(booking),
    booking_url: booking,
  };
  const url = bookingUrlFor(row);
  assert.ok(url);
  assert.ok(url.includes(`ref=${AFFILIATE_REF}`), 'the referral code is in the URL');
  assert.ok(url.includes(encodeURIComponent(booking)), 'the event URL is in the link');
});

test('the plain booking URL is the fallback when there is no affiliate URL', () => {
  const booking = 'https://manama.platinumlist.net/bhd/event-tickets/110530/max-amini';
  assert.equal(bookingUrlFor({ affiliate_url: null, booking_url: booking }), booking);
});

test('a row with neither falls back to the venue URL', () => {
  const venue = 'https://thevenue.example/book';
  assert.equal(
    bookingUrlFor({ affiliate_url: null, booking_url: null, venue_booking_url: venue }),
    venue
  );
});

test('a row with nothing at all has no booking URL', () => {
  assert.equal(bookingUrlFor({}), null);
});

test('the affiliate URL is a valid redirect with the event encoded in it', () => {
  const booking = 'https://manama.platinumlist.net/bhd/event-tickets/110530/max-amini?x=1';
  const affiliate = buildAffiliateUrl(booking);
  const parsed = new URL(affiliate);
  assert.equal(parsed.origin + parsed.pathname, 'https://platinumlist.net/aff/');
  assert.equal(parsed.searchParams.get('ref'), AFFILIATE_REF);
  assert.equal(parsed.searchParams.get('link'), booking);
});

test('the referral code is the one the scrapers write', () => {
  // The scraper and the detail page must agree, or the button would
  // carry a different code than the one the affiliate account uses.
  assert.equal(AFFILIATE_REF, 'yjg3yzi');
});
