import { Metadata } from 'next';
import PageBeingRebuilt from '@/components/common/PageBeingRebuilt';

/**
 * LADIES' NIGHTS — A HONEST PLACEHOLDER.
 *
 * WHAT THIS PAGE WAS
 * ------------------
 * A hard-coded set of venue listings with no database query anywhere in the
 * file:
 *
 *   $ grep -cE "from\('venues'\)|supabase|createClient" \
 *       src/app/ladies-night-bahrain/page.tsx
 *   0
 *
 * It listed seventeen named venues against seven days of the week, each
 * with an offer, a time and a description:
 *
 *   Trader Vic's    Tuesday    "Happy hour prices for ladies all night"
 *   CUT Lounge      Wednesday  "3 complimentary drinks"
 *   JJ's Irish Pub  Thursday   "Ladies drink free all night"
 *   Club Wahoo      Wednesday  "Free entry and drinks until midnight"
 *   Typhoon         Tuesday    "Free entry and drinks"
 *   ... and twelve more.
 *
 * Some of those venues have closed. The offers, the days, the times and
 * the prices were never verified against the venue, and they are not true
 * now. The page ranks at or near the first position for "ladies night
 * bahrain", so people were acting on them.
 *
 * The route also emitted Event, Offer, LocalBusiness and FAQPage JSON-LD
 * asserting all of it, and linked twenty-one times to /venues — which is
 * itself a 308 to /places, so those links never resolved to a venue page
 * at all.
 *
 * WHAT THIS PAGE IS NOW
 * ---------------------
 * An honest placeholder. The URL is kept, because the position is worth
 * keeping. The false content is removed, not the page.
 *
 * There is NO structured data on this route. Emitting none is the
 * correct answer: structured data that asserts things we cannot verify
 * is worse than no structured data, because a crawler believes it.
 *
 * There are no venue links. The three links below point at pages that are
 * database-driven and carry verified content:
 *
 *   /events   HTTP 200  - 67 real event links on the page
 *   /cinema   HTTP 200
 *   /places   HTTP 200  - 13 venue pages
 *
 * (/venues was deliberately NOT used: it answers HTTP 308 to /places, and
 * the brief asks for links that currently return 200.)
 *
 * Nothing goes on this page that has not been confirmed with the venue.
 * The rebuild for 2027 will be done from direct confirmation, one venue
 * at a time, and it is a separate piece of work from this removal.
 */

export const metadata: Metadata = {
  // `absolute` because the title already ends with "| Bahrain Nights" and
  // the layout template appends it again. The same pattern is used by
  // src/app/guides/best-fine-dining-bahrain/page.tsx.
  title: {
    absolute: "Ladies' Nights in Bahrain — Being Rebuilt for 2027 | Bahrain Nights",
  },
  description:
    "Our ladies' nights listings are being rebuilt for 2027, with every venue and offer confirmed directly with the venue. Here's what's on in Bahrain in the meantime.",
  alternates: {
    canonical: 'https://www.bahrainnights.com/ladies-night-bahrain',
  },
  openGraph: {
    title: "Ladies' Nights in Bahrain — Being Rebuilt for 2027",
    description:
      "Our ladies' nights listings are being rebuilt for 2027, with every venue and offer confirmed directly with the venue.",
    url: 'https://www.bahrainnights.com/ladies-night-bahrain',
    siteName: 'Bahrain Nights',
    images: ['https://www.bahrainnights.com/og-ladies-night.jpg'],
    type: 'article',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: "Ladies' Nights in Bahrain — Being Rebuilt for 2027",
    description:
      "Our ladies' nights listings are being rebuilt for 2027, with every venue and offer confirmed directly with the venue.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function LadiesNightPage() {
  return (
    <PageBeingRebuilt
      heading={'Ladies\u2019 Nights in Bahrain'}
      path="/ladies-night-bahrain"
      eyebrow="Being rebuilt for 2027"
      leadIn="In the meantime:"
      paragraphs={[
        'We have taken this page down to its foundations.',
        'The listings that were here had gone out of date — some of the venues have closed, and the details we were showing were no longer accurate. Rather than leave them up, we removed them.',
        'We are rebuilding this page from scratch for 2027, confirming every venue, night and offer directly with the venue before it goes up. Nothing will appear here that we have not checked ourselves.',
      ]}
      links={[
        { title: 'What\u2019s on in Bahrain this week', href: '/events' },
        { title: 'Cinema showtimes', href: '/cinema' },
        { title: 'Venues', href: '/places' },
      ]}
    />
  );
}
