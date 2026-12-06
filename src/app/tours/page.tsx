import { Suspense } from 'react';
import { createClient } from '@supabase/supabase-js';
import ToursPageClient, { Tour } from '@/components/tours/ToursPageClient';
import BreadcrumbSchema from '@/components/SEO/BreadcrumbSchema';
import TourListSchema from '@/components/SEO/TourListSchema';
import { decodeHtmlEntities } from '@/lib/entities';

// ISR: revalidate every hour
export const revalidate = 3600;

// Fetch tours
async function getTours(): Promise<Tour[]> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  // Local builds have no Supabase credentials; return empty rather than
  // failing. On Vercel (process.env.VERCEL === '1') a missing credential is
  // a real failure and must break the build loudly.
  if (!supabaseUrl || !supabaseServiceKey) {
    if (process.env.VERCEL) {
      throw new Error('Supabase credentials missing at build time');
    }
    return [];
  }
  const supabase = createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });

  const { data, error } = await supabase
    .from('tours')
    .select(`
      *,
      tour_providers (
        id,
        name,
        slug,
        logo_url,
        is_verified,
        rating,
        review_count
      )
    `)
    .eq('is_active', true)
    .order('is_featured', { ascending: false })
    .order('tripadvisor_rating', { ascending: false, nullsFirst: false })
    .order('display_order', { ascending: true });

  if (error) {
    throw new Error('Supabase query failed: tours');
  }

  if (!data || data.length === 0) {
    return [];
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return data.map((tour: any) => {
    // Decoded ONCE, into locals, and the fallback derives from the
    // DECODED description. The old code fell back to the RAW
    // `tour.description`, so a tour with no `short_description` showed a
    // truncated string that still carried `&rsquo;` while the
    // `description` field beside it was clean — the same field reading
    // differently depending on which branch produced it.
    const description = decodeHtmlEntities(tour.description);
    const shortDescription = decodeHtmlEntities(tour.short_description);
    return {
    id: tour.id,
    name: tour.name,
    slug: tour.slug || tour.id,
    description: description || '',
    shortDescription: shortDescription || (description ? `${description.substring(0, 150)}...` : ''),
    tourType: tour.tour_type || 'Day Tours',
    category: tour.category || 'Day Tours',
    duration: tour.duration || '2-4 hours',
    durationHours: tour.duration_hours || null,
    groupSize: tour.group_size || 'Small group',
    maxParticipants: tour.max_participants || null,
    languages: tour.languages || ['English'],
    image: tour.image_url || 'https://images.unsplash.com/photo-1469474968028-56623f02e42e?w=800&h=500&fit=crop',
    priceFrom: tour.price_from || null,
    pricePer: tour.price_per || 'person',
    currency: tour.currency || 'BHD',
    includes: tour.includes || [],
    highlights: tour.highlights || [],
    areasCovered: tour.areas_covered || [],
    suitableFor: tour.suitable_for || [],
    difficultyLevel: tour.difficulty_level || 'Easy',
    rating: tour.tripadvisor_rating || tour.rating || null,
    reviewCount: tour.tripadvisor_reviews || tour.review_count || 0,
    tripadvisorUrl: tour.tripadvisor_url || null,
    isFeatured: tour.is_featured || false,
    provider: tour.tour_providers ? {
      id: tour.tour_providers.id,
      name: tour.tour_providers.name,
      slug: tour.tour_providers.slug,
      logo: tour.tour_providers.logo_url,
      isVerified: tour.tour_providers.is_verified,
      rating: tour.tour_providers.rating,
      reviewCount: tour.tour_providers.review_count,
    } : tour.provider_name ? {
      name: tour.provider_name,
    } : null,
    };
  });
}

// Server Component
export default async function ToursPage() {
  const tours = await getTours();

  return (
    <>
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: 'https://www.bahrainnights.com' },
          { name: 'Tours & Experiences', url: 'https://www.bahrainnights.com/tours' },
        ]}
      />
      <TourListSchema
        tours={tours.map(t => ({
          id: t.id,
          name: t.name,
          slug: t.slug,
          description: t.description,
          shortDescription: t.shortDescription,
          image: t.image,
          duration: t.duration,
          category: t.category,
          priceFrom: t.priceFrom,
          currency: t.currency,
          rating: t.rating,
        }))}
        pageTitle="Tours & Experiences in Bahrain"
        pageDescription="Book the best tours and experiences in Bahrain. Cultural heritage tours, pearl diving, food tours, boat trips to islands, and private guided experiences with local experts."
        pageUrl="https://www.bahrainnights.com/tours"
      />
      <Suspense fallback={null}>
        <ToursPageClient initialTours={tours} />
      </Suspense>
    </>
  );
}

// Metadata for SEO
export const metadata = {
  title: 'Tours & Experiences in Bahrain - Cultural, Pearl Diving, Food Tours',
  description: 'Book the best tours and experiences in Bahrain. Cultural heritage tours, pearl diving, food tours, boat trips to islands, and private guided experiences with local experts.',
  keywords: ['Bahrain tours', 'pearl diving Bahrain', 'cultural tours Bahrain', 'food tours Bahrain', 'local guides Bahrain', 'private tours Bahrain', 'things to do Bahrain', 'island tours Bahrain'],
  openGraph: {
    title: 'Tours & Experiences in Bahrain',
    description: 'Discover Bahrain with expert local guides. Cultural tours, pearl diving, food experiences, and island boat trips.',
    url: 'https://www.bahrainnights.com/tours',
    siteName: 'Bahrain Nights',
    type: 'website',
    images: [
      {
        url: 'https://www.bahrainnights.com/og-tours.jpg',
        width: 1200,
        height: 630,
        alt: 'Tours in Bahrain',
      },
    ],
  },
  alternates: {
    canonical: 'https://www.bahrainnights.com/tours',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Tours & Experiences in Bahrain',
    description: 'Discover Bahrain with expert local guides. Cultural tours, pearl diving, food experiences, and island boat trips.',
  },
  robots: {
    index: true,
    follow: true,
  },
};
