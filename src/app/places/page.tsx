import { OG_IMAGE } from '@/lib/og';
import { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import PlacesPageClient from './PlacesPageClient';
import { getAdminClient } from '@/lib/supabase/server';
import { PUBLIC_VENUE_SELECT } from '@/lib/public-venue-fields';
import { resolvePlacesCountry, venueCountry } from '@/lib/places-country';
import { decodeVenueRows } from '@/lib/entities';
import type { Venue } from '@/types/database';
import BreadcrumbSchema from '@/components/SEO/BreadcrumbSchema';

export const metadata: Metadata = {
  title: 'Best Restaurants, Lounges, Cafes & Nightlife in Bahrain',
  description: 'Discover the best dining and nightlife spots in Bahrain. Explore top restaurants, cafes, lounges, and nightclubs across Manama, Seef, Juffair, and more.',
  keywords: 'bahrain restaurants, bahrain nightlife, bahrain lounges, bahrain cafes, best restaurants bahrain, nightclubs bahrain, dining bahrain',
  alternates: {
    canonical: 'https://www.bahrainnights.com/places',
  },
  openGraph: {
    title: 'Best Restaurants, Lounges, Cafes & Nightlife in Bahrain',
    description: 'Discover the best dining and nightlife spots in Bahrain. Explore top restaurants, cafes, lounges, and nightclubs.',
    type: 'website',
    locale: 'en_BH',
    url: 'https://www.bahrainnights.com/places',
    siteName: 'BahrainNights',
  images: [OG_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Best Restaurants, Lounges, Cafes & Nightlife in Bahrain',
    description: 'Discover the best dining and nightlife spots in Bahrain. Explore top restaurants, cafes, lounges, and nightclubs.',
  },
};

/**
 * THE VENUES ARE FETCHED ON THE SERVER, IN ONE ROUND-TRIP.
 *
 * The page used to render nothing but "Loading venues..." and fetch every
 * row from the browser, so the Surprise Me control did not exist until
 * that fetch resolved — and a tap before hydration does nothing at all.
 * Fetching here puts the grid AND the control in the first paint.
 *
 * ONE QUERY, NOT TWO. The list for the selected country and the
 * per-country counts both come from the same rows. Two queries meant two
 * Supabase round-trips on every request — measured at 450 ms + 940 ms,
 * which is a second of TTFB on a listing page for 13 cards.
 *
 * THE COUNTRY FILTER IS THE SAME ONE THE API APPLIES: the default is
 * Bahrain, and an explicit country is matched exactly. Two implementations
 * of the same rule would drift, and the drift would show up as a flash of
 * the wrong country's rows.
 */
async function getPlacesSeed(country: string): Promise<{ venues: Venue[]; counts: Record<string, number> }> {
  const supabase = getAdminClient();
  const { data, error } = await supabase
    .from('venues')
    .select(PUBLIC_VENUE_SELECT)
    .eq('status', 'approved')
    .or('is_hidden.is.null,is_hidden.eq.false');
  if (error) {
    console.error('Places: server venue fetch failed:', error.message);
    return { venues: [], counts: {} };
  }
  // Decoded here, at the read boundary, so the server-rendered grid and the
  // client-refetched grid show identical text. The venues table is clean
  // today, but a venue description is free text typed by a venue owner in
  // the portal, so it can carry entities the day it is typed.
  const rows = decodeVenueRows(data || []) as unknown as (Venue & { country?: string | null })[];

  // The counts the country selector needs, to know which countries can be
  // offered at all. The API computes the same thing on demand.
  const counts: Record<string, number> = {};
  for (const v of rows) {
    const c = venueCountry(v);
    counts[c] = (counts[c] || 0) + 1;
  }

  // The selected country's rows, in the SAME order the API returns them,
  // so the server-rendered grid and the client-refetched grid are in the
  // same order. A different order reshuffles the cards under the finger.
  const venues = rows
    .filter((v) => venueCountry(v) === country)
    .sort((a, b) => (b.like_count || 0) - (a.like_count || 0))
    .slice(0, 100);

  return { venues, counts };
}

/**
 * THE SEED IS CACHED FOR A MINUTE.
 *
 * The query is a network round-trip to Supabase — measured at 450–940 ms —
 * and paying it on every request would put a second on the TTFB of a
 * listing page with 13 cards. A minute of caching is far shorter than the
 * five the public venues API already serves its rows for.
 */
const getCachedPlacesSeed = unstable_cache(
  (country: string) => getPlacesSeed(country),
  ['places-seed'],
  { revalidate: 60 }
);

/**
 * THE PAGE IS RENDERED PER REQUEST.
 *
 * The grid is a client component that reads `useSearchParams()`, and a
 * client component that calls `useSearchParams()` inside a Suspense
 * boundary makes the App Router defer that whole subtree to the client —
 * so the STATIC build of this page shipped the "Loading venues..." shell
 * and nothing else. Verified on production: 0 venue cards, 0 controls in
 * the HTML.
 *
 * Rendering per request puts the cards and the control in the HTML the
 * crawler and the visitor receive. The cost is one Supabase round-trip.
 */
export default async function PlacesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const raw = params.country;
  /*
   * THE SAME RESOLVER THE CLIENT USES.
   *
   * `?country=bahrain` — the lowercase slug the chips write — must mean
   * Bahrain here too. Resolving the raw value on the server and the
   * normalised value on the client is how the page came to render an
   * EMPTY first paint for the exact URL its own country chips produce.
   */
  const country = resolvePlacesCountry(Array.isArray(raw) ? raw[0] : raw);
  const { venues, counts } = await getCachedPlacesSeed(country);

  return (
    <>
      <BreadcrumbSchema items={[
        { name: 'Home', url: 'https://www.bahrainnights.com' },
        { name: 'Places', url: 'https://www.bahrainnights.com/places' }
      ]} />
      <PlacesPageClient initialVenues={venues} initialCountryCounts={counts} />
    </>
  );
}
