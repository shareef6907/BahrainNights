/**
 * AttractionListSchema Component
 * Generates JSON-LD structured data for attraction listing pages
 *
 * THE URL IS THE SLUG, NOT THE ROW ID.
 * -----------------------------------
 * This used to build `url` from `attraction.id`, which is the row's UUID.
 * The attraction DETAIL page is routed by slug (`/attractions/[slug]`), so
 * every URL in the structured data was a 404:
 *
 *   schema said   https://www.bahrainnights.com/attractions/7d9354c7-eeba-...
 *   the page is   https://www.bahrainnights.com/attractions/archaeology-of-muharraq-110075
 *
 * All 37 items pointed at URLs that do not exist. A structured data block
 * whose every `url` 404s tells Google the page is describing a set of
 * missing things — it is worse than having no ItemList at all, because it
 * is a positive claim that is false.
 *
 * `id` is kept in the interface (it is the React key) but is NEVER used to
 * build a URL.
 */

import { toSafeJsonLd } from '@/lib/json-ld';
/**
 * THE DESCRIPTIONS ARE ALREADY DECODED.
 *
 * The stored text contains `&rsquo;` and friends as LITERAL characters. In
 * a normal HTML text node the browser decodes those, so the card reads
 * "you're". Inside a `<script>` block nothing decodes it at all, so the
 * JSON-LD used to ship the six characters "&rsquo;" to Google verbatim.
 *
 * The decoding happens ONCE, at the read boundary — `getAttractions()` in
 * `src/lib/db/attractions.ts` runs every row through the shared decoder in
 * `src/lib/entities.ts`. This component used to carry its own private copy
 * of that decoder, and having two is how the two drifted apart: the copy
 * here decoded `&eacute;` but not `&ndash;`, and decoded `&nbsp;` while
 * the scraper's copy did not.
 *
 * Decoding here as well would be a SECOND pass, which is a bug, not
 * belt-and-braces: `&amp;rsquo;` would become `&rsquo;` on the first pass
 * and then `’` on the second — the wrong answer for text that legitimately
 * contains the literal characters "&amp;rsquo;".
 */

interface AttractionItem {
  id: string;
  /** The URL segment. `id` is the row UUID; only `slug` resolves. */
  slug: string;
  title: string;
  description?: string | null;
  image_url?: string | null;
  location?: string | null;
}

interface AttractionListSchemaProps {
  attractions: AttractionItem[];
  pageTitle: string;
  pageDescription: string;
  pageUrl: string;
}

export default function AttractionListSchema({
  attractions,
  pageTitle,
  pageDescription,
  pageUrl,
}: AttractionListSchemaProps) {
  /*
   * THE LIST IS THE PAGE.
   *
   * The schema used to slice to 10 while declaring `numberOfItems` as the
   * FULL count — so the block claimed 37 items and showed 10. Google
   * validates `numberOfItems` against the entries, and a mismatch is a
   * failed validation.
   *
   * Every item the page renders is now in the list, and the two counts
   * agree by construction. On a filtered view (/attractions?category=…) the
   * schema describes the filtered set, which is what is on the page.
   */
  const items = attractions.map((attraction, index) => {
    // The canonical URL of the attraction. The same string is used for
    // `@id` and `url` — they must agree, because `@id` is the entity
    // identifier and `url` is where that entity lives.
    const url = `https://www.bahrainnights.com/attractions/${attraction.slug}`;
    return {
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': 'TouristAttraction',
        '@id': url,
        name: attraction.title,
        url,
        description: attraction.description?.slice(0, 200) || attraction.title,
        image: attraction.image_url || 'https://www.bahrainnights.com/og-image.png',
        address: {
          '@type': 'PostalAddress',
          streetAddress: attraction.location || 'Bahrain',
          addressLocality: 'Manama',
          addressCountry: 'BH',
        },
      },
    };
  });

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: pageTitle,
    description: pageDescription,
    url: pageUrl,
    numberOfItems: items.length,
    itemListElement: items,
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: toSafeJsonLd(schema) }}
    />
  );
}
