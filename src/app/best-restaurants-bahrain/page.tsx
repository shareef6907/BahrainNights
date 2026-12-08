import { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import BreadcrumbSchema from '@/components/SEO/BreadcrumbSchema';
import PlaceGrid from '@/components/places/PlaceGrid';
import { Place } from '@/components/places/PlaceCard';
import InternalLinks from '@/components/SEO/InternalLinks';
import { decodeVenueRows } from '@/lib/entities';

/**
 * BEST RESTAURANTS IN BAHRAIN — REBUILT FROM THE DATABASE.
 *
 * WHAT THIS PAGE WAS
 * ------------------
 * A hand-written list of twelve restaurants with an invented rating on
 * every one of them and an invented price range:
 *
 *   { name: 'CUT by Wolfgang Puck', cuisine: 'American Steakhouse',
 *     location: 'Four Seasons', price: '$$$$', rating: 4.8,
 *     desc: 'Celebrity chef steakhouse with dry-aged cuts...' }
 *
 * Twenty-three more like it, and an ItemList JSON-LD naming seven of them
 * as the best, and a FAQPage whose answers asserted that "the best
 * restaurants in Bahrain include CUT by Wolfgang Puck, Plums, Bushido and
 * Masso".
 *
 * NONE of those ratings came from anywhere. We have no review system.
 * A rating with no source is a fabricated endorsement.
 *
 * It also had a database query that never worked:
 *
 *   .select('id, name, slug, category, cuisine, area, rating,
 *            price_range, image_url')
 *
 * `venues.cuisine`, `venues.rating` and `venues.image_url` do not exist
 * (the real columns are `cuisine_types`, `cover_image_url`, and there is
 * no rating column at all), so PostgREST returned 42703, the try/catch
 * swallowed it, and the page fell back to the hardcoded list:
 *
 *   $ (the query as written in the old file)
 *   HTTP 400 {"code":"42703","message":"column venues.cuisine does not exist"}
 *
 * WHAT THIS PAGE IS NOW
 * ---------------------
 * The approved restaurants, from the database, using the house PlaceCard.
 *
 * The query below selects only columns that exist. There is no rating, no
 * price and no cuisine column in it, because there is no rating column in
 * the table and no venue has a price_range or a cuisine_types value.
 *
 * Every field rendered comes from the row.
 */

export const metadata: Metadata = {
  // `absolute` because the title already ends with "| Bahrain Nights" and
  // the layout template appends it again.
  title: {
    absolute: 'Best Restaurants in Bahrain — Verified Dining | Bahrain Nights',
  },
  description:
    'The restaurants in Bahrain we have confirmed and published, with the address, the hours and a link to each one. No ratings, no invented prices.',
  alternates: {
    canonical: 'https://www.bahrainnights.com/best-restaurants-bahrain',
  },
  openGraph: {
    title: 'Best Restaurants in Bahrain — Verified Dining',
    description:
      'The restaurants in Bahrain we have confirmed and published, with the address, the hours and a link to each one.',
    url: 'https://www.bahrainnights.com/best-restaurants-bahrain',
    siteName: 'Bahrain Nights',
    images: ['https://www.bahrainnights.com/og-best-restaurants.jpg'],
    type: 'article',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Best Restaurants in Bahrain — Verified Dining',
    description:
      'The restaurants in Bahrain we have confirmed and published, with the address, the hours and a link to each one.',
  },
  robots: {
    index: true,
    follow: true,
  },
};

const SITE_URL = 'https://www.bahrainnights.com';

interface VenueRow {
  id: string;
  name: string;
  slug: string;
  category: string;
  subcategories: string[] | null;
  description: string | null;
  address: string | null;
  area: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  instagram: string | null;
  opening_hours: Record<string, unknown> | null;
  features: string[] | null;
  gallery: string[] | null;
  cover_image_url: string | null;
  logo_url: string | null;
  like_count: number | null;
  is_featured: boolean | null;
  membership_tier: string | null;
  country: string | null;
}

/**
 * THE HOUSE MAPPING, the same one src/app/places/PlacesPageClient.tsx uses
 * for venueToPlace, so a restaurant card on this page is identical to a
 * venue card on /places.
 */
function venueToPlace(venue: VenueRow): Place {
  const openingHours = (venue.opening_hours as Place['openingHours'] & { hideHours?: boolean }) || {};
  const hideHours = openingHours.hideHours === true;

  return {
    id: venue.id,
    name: venue.name,
    slug: venue.slug,
    category: venue.category,
    subcategory: venue.subcategories || [],
    description: venue.description || '',
    address: venue.address || '',
    area: venue.area || '',
    latitude: venue.latitude || 0,
    longitude: venue.longitude || 0,
    phone: venue.phone || undefined,
    email: venue.email || undefined,
    website: venue.website || undefined,
    instagram: venue.instagram || undefined,
    openingHours: openingHours,
    hideHours: hideHours,
    features: venue.features || [],
    images: venue.cover_image_url
      ? [venue.cover_image_url, ...(venue.gallery || [])]
      : venue.gallery || [],
    logo: venue.logo_url || '',
    upcomingEventsCount: 0,
    likeCount: venue.like_count || 0,
    is_featured: venue.is_featured || false,
    membership_tier: (venue.membership_tier || 'free') as Place['membership_tier'],
    country: venue.country || 'Bahrain',
  };
}

/**
 * The approved restaurants.
 *
 * Only columns that exist on `venues` are selected. There is deliberately
 * no `rating`, no `price_range` and no `cuisine` in this list: the first
 * does not exist as a column, and the other two are null on every approved
 * row, so selecting them would advertise data we do not have.
 */
async function getApprovedRestaurants(): Promise<VenueRow[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return [];

  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await supabase
    .from('venues')
    .select(
      'id, name, slug, category, subcategories, description, address, area, ' +
        'latitude, longitude, phone, email, website, instagram, opening_hours, ' +
        'features, gallery, cover_image_url, logo_url, like_count, is_featured, ' +
        'membership_tier, country'
    )
    .eq('status', 'approved')
    .eq('category', 'restaurant')
    .order('name', { ascending: true });

  if (error) {
    // Not swallowed. A failure here must be visible, or the page quietly
    // becomes an empty shell and nobody notices.
    console.error('Error fetching approved restaurants:', error);
    return [];
  }

  // The typed `SupabaseClient` makes `data` a union of the row type and
  // the error type, so this has to go through `unknown` first. Same cast
  // as src/app/bahrain-events-this-week/page.tsx.
  // Decoded at the READ BOUNDARY, like every other path that renders a
  // stored description. See src/lib/entities.ts.
  return decodeVenueRows((data || []) as unknown as VenueRow[]);
}

export default async function BestRestaurantsPage() {
  const venues = await getApprovedRestaurants();
  const places = venues.map(venueToPlace);

  return (
    <main className="min-h-screen bg-gradient-to-b from-gray-900 via-gray-900 to-black text-white">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: SITE_URL },
          { name: 'Best Restaurants in Bahrain', url: `${SITE_URL}/best-restaurants-bahrain` },
        ]}
      />

      <section className="relative py-20 px-4 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-orange-900/30 to-amber-900/30" />
        <div className="absolute top-20 left-10 w-72 h-72 bg-orange-500/20 rounded-full blur-3xl" />

        <div className="max-w-6xl mx-auto relative z-10">
          {/* Breadcrumb */}
          <nav className="mb-8">
            <ol className="flex items-center gap-2 text-sm text-gray-400">
              <li>
                <Link href="/" className="hover:text-white transition">
                  Home
                </Link>
              </li>
              <li>/</li>
              <li className="text-white">Best Restaurants in Bahrain</li>
            </ol>
          </nav>

          <div className="text-center">
            <span className="inline-block px-4 py-1.5 bg-gradient-to-r from-orange-500/20 to-amber-500/20 rounded-full text-orange-300 text-sm mb-4">
              {places.length} verified {places.length === 1 ? 'restaurant' : 'restaurants'}
            </span>
            <h1 className="text-4xl md:text-6xl font-bold mb-6 bg-gradient-to-r from-white via-orange-200 to-amber-200 bg-clip-text text-transparent">
              Best Restaurants in Bahrain
            </h1>
            <p className="text-lg text-gray-300 max-w-2xl mx-auto">
              Every restaurant here has been confirmed and published by its
              venue. We do not publish a rating, a star score or a price
              range, because we have no source for them — the address, the
              hours and the description below come straight from the venue.
            </p>
          </div>
        </div>
      </section>

      <section className="py-12 px-4">
        <div className="max-w-6xl mx-auto">
          {places.length > 0 ? (
            <PlaceGrid places={places} selectedCategory="restaurant" />
          ) : (
            <div className="text-center py-16">
              <p className="text-lg text-gray-300 mb-6">
                There are no published restaurants to show right now.
              </p>
              <Link
                href="/places"
                className="inline-block px-6 py-3 bg-gradient-to-r from-orange-600 to-amber-600 rounded-full font-semibold text-white hover:opacity-90 transition"
              >
                See all places
              </Link>
            </div>
          )}
        </div>
      </section>

      <InternalLinks
        links={[
          { title: 'Dining & Nightlife in Bahrain', href: '/places' },
          { title: 'What’s on in Bahrain this week', href: '/events' },
          { title: 'Cinema showtimes', href: '/cinema' },
          { title: 'Things to Do in Bahrain', href: '/things-to-do-in-bahrain' },
        ]}
      />
    </main>
  );
}
