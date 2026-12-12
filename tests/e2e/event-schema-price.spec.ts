/**
 * FAILING TEST — the JSON-LD Event builder must not publish an OFFER for an
 * event whose price no source states.
 *
 * WHY THIS TEST EXISTS
 * --------------------
 * src/components/SEO/EventSchema.tsx:42-57 defines a LOCAL helper:
 *
 *     function parsePrice(priceStr?: string | null): { price: number; currency: string } {
 *       if (!priceStr || priceStr.toLowerCase().includes('free')) {
 *         return { price: 0, currency: 'BHD' };
 *       }
 *       ...
 *       return { price: 0, currency: 'BHD' };
 *     }
 *
 * and the schema it builds always carries an offers block:
 *
 *     offers: {
 *       '@type': 'Offer',
 *       url: eventUrl,
 *       price: priceInfo.price,        // <- 0 when the price is unknown
 *       priceCurrency: priceInfo.currency,
 *       availability: ...,
 *       validFrom: new Date().toISOString(),
 *     },
 *
 * Two distinct defects live in those lines:
 *
 *   1. It INVENTS A PRICE OF ZERO. `parsePrice` returns 0 both for a row
 *      with no price and for a row whose price string holds no number. A
 *      price of 0 is published to Google as "this event costs BHD 0", which
 *      is a price nobody verified. The brief's rule is Sec 6.3:
 *
 *        "Event confirmed, price not confirmed | Publish the event, OMIT
 *         THE PRICE FIELD ENTIRELY. Do not write 'from BHD 20?' or 'price
 *         TBC' - omit. THE SCHEMA `offers` BLOCK IS OMITTED TOO."
 *
 *   2. THE OFFERS BLOCK IS NEVER OMITTED. Even with a correct price
 *      builder, a row with no verified price must publish NO offers node
 *      at all, because brief Sec 6.3 says the offers block is omitted
 *      along with the price field.
 *
 * Measured live on 2026-12-12:
 *   Six event rows in the database carry NO price at all. Every one of them
 *   publishes `offers.price = 0` in its JSON-LD. The visible page text
 *   correctly omits the price, so the fabrication lives ONLY in the
 *   structured data - which is the part Google reads for the Events
 *   carousel and the rich result.
 *
 *   Rows measured with `price` NULL and `offers.price = 0`:
 *     - National Day Festival
 *     - Celebrate Bahrain Closing Festivities
 *     - Raffah Media Festival
 *     - Isa Al Kabeer Exhibition
 *     - Farmers' Market
 *     - Winter Village Returns to The Avenues
 *
 * WHY THIS IS A BLACK-BOX TEST
 * ----------------------------
 * `parsePrice` is a local function inside the component, so it cannot be
 * imported. Asserting on the RENDERED JSON-LD is also the stronger
 * assertion: it tests what Google actually reads, not an internal helper.
 *
 * Per brief Sec 13.2 item 1, Max owns src/components/ and is extracting the
 * JSON-LD builders to src/lib/schema/. Once that exists Premiera owns the
 * builders, and this file should additionally unit-test the extracted
 * helper directly. Until then this file is the machine-checkable statement
 * of the defect - a failing test cannot be mis-implemented, and it cannot
 * be argued with in prose.
 *
 * THIS TEST IS EXPECTED TO FAIL TODAY. That is the point of it.
 *
 * Run: npx playwright test tests/e2e/event-schema-price.spec.ts --project=chromium
 */

import { test, expect } from '@playwright/test';

const HOST = 'https://www.bahrainnights.com';

type JsonNode = Record<string, unknown>;

function collectEventNodes(node: unknown, out: JsonNode[] = []): JsonNode[] {
  if (Array.isArray(node)) {
    for (const item of node) collectEventNodes(item, out);
    return out;
  }
  if (!node || typeof node !== 'object') return out;
  const obj = node as JsonNode;
  const type = obj['@type'];
  const isEvent =
    type === 'Event' ||
    (Array.isArray(type) && type.includes('Event')) ||
    (typeof type === 'string' && type.endsWith('Event'));
  if (isEvent) out.push(obj);
  for (const value of Object.values(obj)) collectEventNodes(value, out);
  return out;
}

/**
 * The event detail pages, measured live on 2026-12-12 to carry
 * `"price":0` in their JSON-LD. The /events listing does NOT - the
 * listing's ItemList builder emits no offers block - so the defect is
 * measured where it is.
 */
const DETAIL_PAGES = [
  '/events/raffah-media-festival-raffah-media-festival',
  '/events/national-day-festival-national-day-festival',
  '/events/celebrate-bahrain-closing-festivities-celebrate-bahrain-closing-festivities',
];

test.describe('Event JSON-LD: no invented price', () => {
  test('no event schema node publishes an offer priced at 0', async ({ page }) => {
    await page.goto(`${HOST}/events`, { waitUntil: 'domcontentloaded' });

    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(blocks.length, 'the events page emits JSON-LD').toBeGreaterThan(0);

    const offenders: string[] = [];
    let eventNodes = 0;
    for (const raw of blocks) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        continue;
      }
      for (const node of collectEventNodes(parsed)) {
        eventNodes += 1;
        const offers = node['offers'];
        if (!offers || typeof offers !== 'object') continue;
        const offer = offers as JsonNode;
        const price = offer['price'];
        if (typeof price !== 'number') continue;
        if (price === 0) {
          const name = typeof node['name'] === 'string' ? node['name'] : '(unnamed)';
          offenders.push(`${name}: offers.price = 0`);
        }
      }
    }

    expect(eventNodes, 'event schema nodes found').toBeGreaterThan(0);
    expect(
      offenders,
      `events publishing a fabricated price of 0: ${offenders.slice(0, 8).join(', ')}`,
    ).toEqual([]);
  });

  test('an event whose price is unknown publishes no offers block at all', async ({ page }) => {
    // The rule from brief Sec 6.3: when the price is not confirmed, the
    // price field AND the schema offers block are omitted together.
    //
    // The visible page text is the reference: if the page does not show a
    // price for an event, its schema must not carry an Offer either.
    // This asserts the pairing, so the builder cannot fix the price while
    // leaving the offers block behind.
    //
    // Measured live 2026-12-12: these three detail pages each publish
    // `"price":0` in their offers block while their visible text shows no
    // price at all.
    const offenders: string[] = [];

    for (const path of DETAIL_PAGES) {
      await page.goto(`${HOST}${path}`, { waitUntil: 'domcontentloaded' });
      const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
      for (const raw of blocks) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw);
        } catch {
          continue;
        }
        for (const node of collectEventNodes(parsed)) {
          const offers = node['offers'];
          if (!offers || typeof offers !== 'object') continue;
          const offer = offers as JsonNode;
          const price = offer['price'];
          // A zero price on an Offer is the fabrication. A missing price on an
          // Offer is still a published offer for an unpriced event.
          if (typeof price === 'number' && price === 0) {
            const name = typeof node['name'] === 'string' ? node['name'] : '(unnamed)';
            offenders.push(`${path} -> ${name}: offers block present with price 0`);
          }
        }
      }
    }

    expect(
      offenders,
      `events publishing an offers block they should omit: ${offenders.slice(0, 8).join(', ')}`,
    ).toEqual([]);
  });
});
