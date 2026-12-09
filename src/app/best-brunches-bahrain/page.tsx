import { Metadata } from 'next';
import PageBeingRebuilt from '@/components/common/PageBeingRebuilt';

/**
 * BEST BRUNCHES IN BAHRAIN — A HONEST PLACEHOLDER.
 *
 * WHAT THIS PAGE WAS
 * ------------------
 * A hand-written list of brunches, each with an invented rating and an
 * invented price range:
 *
 *   { name: 'Al Waha - Gulf Hotel', price: '35-45 BHD', rating: 4.8, ... }
 *   { name: 'Bay View - Four Seasons', price: '45-60 BHD', rating: 4.7, ... }
 *   { name: 'La Med - Ritz-Carlton', price: '40-55 BHD', rating: 4.6, ... }
 *
 * and an ItemList JSON-LD naming seven of them as the best brunches, and
 * a FAQPage whose answers asserted what a brunch costs.
 *
 * None of it came from anywhere. We have no review system, so a rating on
 * a brunch is a fabricated endorsement, and "35-45 BHD" is a price we
 * never had a source for.
 *
 * WHY A PLACEHOLDER AND NOT A REBUILD
 * ----------------------------------
 * Because there is not enough verified data. Not ONE approved venue has
 * brunch information:
 *
 *   $ (approved venues with a brunch feature or brunch cuisine)
 *   (none)
 *
 * There is no approved venue row for a Friday brunch. Publishing a
 * brunch page from the database today would mean publishing a page with
 * nothing on it, or padding it with the invented list we are removing.
 *
 * The page keeps its URL, stays 200 and stays indexed. It uses the shared
 * PageBeingRebuilt layout, the same one /ladies-night-bahrain uses.
 */

export const metadata: Metadata = {
  // `absolute` because the title already ends with "| Bahrain Nights" and
  // the layout template appends it again.
  title: {
    absolute: 'Best Brunches in Bahrain — Being Rebuilt for 2027 | Bahrain Nights',
  },
  description:
    'Our brunch listings are being rebuilt for 2027, with every venue confirmed directly with the venue. Here is what else is on in Bahrain in the meantime.',
  alternates: {
    canonical: 'https://www.bahrainnights.com/best-brunches-bahrain',
  },
  openGraph: {
    title: 'Best Brunches in Bahrain — Being Rebuilt for 2027',
    description:
      'Our brunch listings are being rebuilt for 2027, with every venue confirmed directly with the venue.',
    url: 'https://www.bahrainnights.com/best-brunches-bahrain',
    siteName: 'Bahrain Nights',
    images: ['https://www.bahrainnights.com/og-best-brunches.jpg'],
    type: 'article',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Best Brunches in Bahrain — Being Rebuilt for 2027',
    description:
      'Our brunch listings are being rebuilt for 2027, with every venue confirmed directly with the venue.',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function BestBrunchesPage() {
  return (
    <PageBeingRebuilt
      heading="Best Brunches in Bahrain"
      path="/best-brunches-bahrain"
      eyebrow="Being rebuilt for 2027"
      leadIn="In the meantime:"
      paragraphs={[
        'We have taken this page down to its foundations.',
        'The listings that were here had gone out of date — some of the venues have closed, and the details we were showing were no longer accurate. Rather than leave them up, we removed them.',
        'We are rebuilding this page from scratch for 2027, confirming every venue, price and offer directly with the venue before it goes up. Nothing will appear here that we have not checked ourselves.',
      ]}
      links={[
        { title: 'Dining & Nightlife in Bahrain', href: '/places' },
        { title: "What's on in Bahrain this week", href: '/events' },
        { title: 'Cinema showtimes', href: '/cinema' },
      ]}
    />
  );
}
