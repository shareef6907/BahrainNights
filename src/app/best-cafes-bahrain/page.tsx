import { Metadata } from 'next';
import PageBeingRebuilt from '@/components/common/PageBeingRebuilt';

/**
 * BEST CAFES IN BAHRAIN — A HONEST PLACEHOLDER.
 *
 * WHAT THIS PAGE WAS
 * ------------------
 * A hand-written list of coffee shops, each with an invented rating and
 * an invented price range:
 *
 *   { name: '198 Cafe', rating: 4.8, price: '$$', ... }
 *   { name: 'Crust & Crema', rating: 4.7, price: '$$', ... }
 *   { name: 'Nine Yards Coffee', rating: 4.6, price: '$$', ... }
 *
 * and a FAQPage whose answers named five coffee shops as "the best
 * specialty coffee shops in Bahrain" and four more as the best for
 * studying or working.
 *
 * None of it came from anywhere. We have no review system, so a rating on
 * a coffee shop is a fabricated endorsement.
 *
 * WHY A PLACEHOLDER AND NOT A REBUILD
 * ----------------------------------
 * Because there is not enough verified data. The approved venues table
 * holds ONE cafe:
 *
 *   $ (approved venues by category)
 *   restaurant     3
 *   hotel          3
 *   entertainment-venue 3
 *   cafe           1
 *   nightclub      1
 *   lounge         1
 *   shopping-mall  1
 *
 * One cafe cannot carry a "best cafes in Bahrain" page. Publishing it
 * would mean padding the page with the invented list we are removing, and
 * that is exactly the defect this page has.
 *
 * The page keeps its URL, stays 200 and stays indexed. It uses the shared
 * PageBeingRebuilt layout, the same one /ladies-night-bahrain uses.
 */

export const metadata: Metadata = {
  // `absolute` because the title already ends with "| Bahrain Nights" and
  // the layout template appends it again.
  title: {
    absolute: 'Best Cafes in Bahrain — Being Rebuilt for 2027 | Bahrain Nights',
  },
  description:
    'Our cafe listings are being rebuilt for 2027, with every cafe confirmed directly with the venue. Here is what else is on in Bahrain in the meantime.',
  alternates: {
    canonical: 'https://www.bahrainnights.com/best-cafes-bahrain',
  },
  openGraph: {
    title: 'Best Cafes in Bahrain — Being Rebuilt for 2027',
    description:
      'Our cafe listings are being rebuilt for 2027, with every cafe confirmed directly with the venue.',
    url: 'https://www.bahrainnights.com/best-cafes-bahrain',
    siteName: 'Bahrain Nights',
    images: ['https://www.bahrainnights.com/og-best-cafes.jpg'],
    type: 'article',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Best Cafes in Bahrain — Being Rebuilt for 2027',
    description:
      'Our cafe listings are being rebuilt for 2027, with every cafe confirmed directly with the venue.',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function BestCafesPage() {
  return (
    <PageBeingRebuilt
      heading="Best Cafes in Bahrain"
      path="/best-cafes-bahrain"
      eyebrow="Being rebuilt for 2027"
      leadIn="In the meantime:"
      paragraphs={[
        'We have taken this page down to its foundations.',
        'The listings that were here had gone out of date — some of the cafes have closed, and the details we were showing were no longer accurate. Rather than leave them up, we removed them.',
        'We are rebuilding this page from scratch for 2027, confirming every cafe directly with the venue before it goes up. Nothing will appear here that we have not checked ourselves.',
      ]}
      links={[
        { title: 'Dining & Nightlife in Bahrain', href: '/places' },
        { title: "What's on in Bahrain this week", href: '/events' },
        { title: 'Cinema showtimes', href: '/cinema' },
      ]}
    />
  );
}
