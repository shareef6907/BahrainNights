import { Suspense } from 'react';
import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { getAttractions as fetchAttractions, Attraction as DbAttraction } from '@/lib/db/attractions';
import AttractionsPageClient, { Attraction } from '@/components/attractions/AttractionsPageClient';
import AttractionListSchema from '@/components/SEO/AttractionListSchema';
import BreadcrumbSchema from '@/components/SEO/BreadcrumbSchema';
import { resolveAttractionCategory, requestedAttractionCategory } from '@/lib/attractions/category';

/*
 * THE PAGE IS RENDERED PER REQUEST.
 *
 * It reads `searchParams`, because `/attractions?category=water-sports` has
 * to render the water sports. On a static route the query parameter cannot
 * reach the server at all, and a client-only filter would leave the HTML
 * showing all 37 cards with a filter chip lit up — the same "the shell and
 * nothing else" failure /places had.
 *
 * The DATA is cached instead of the page (see getAttractionsSeed below), so
 * a per-request render costs a cache read, not a Supabase round-trip.
 */
export const dynamic = 'force-dynamic';

// Convert database Attraction to client Attraction type
function toClientAttraction(attr: DbAttraction): Attraction {
  return {
    id: attr.id,
    title: attr.name,
    slug: attr.slug,
    description: attr.description,
    price: attr.price_from,
    price_range: attr.price_range,
    price_currency: attr.currency || 'BHD',
    image_url: attr.image_url,
    venue: attr.area || null,
    location: attr.address || attr.area,
    category: attr.category,
    type: attr.category || 'attraction',
    affiliate_url: attr.booking_url || '',
    source: attr.source || null,
    google_maps_url: attr.google_maps_url || null,
    latitude: attr.latitude || null,
    longitude: attr.longitude || null,
  };
}

/*
 * ONE QUERY, NOT TWO.
 *
 * The page used to call `getAttractions()` and `getCategories()`, and both
 * of them ran the SAME `fetchAttractions({ status: 'active' })` — two
 * identical round-trips to Supabase on every render, to produce one list
 * and a list of its distinct categories. The categories are now derived
 * from the rows that were fetched anyway.
 */
async function fetchAttractionRows(): Promise<DbAttraction[]> {
  try {
    return await fetchAttractions({ status: 'active' });
  } catch (error) {
    console.error('Error fetching attractions:', error);
    return [];
  }
}

/**
 * THE SEED IS CACHED FOR FIVE MINUTES.
 *
 * The query is a network round-trip to Supabase. The page is rendered per
 * request (it reads `searchParams`), so paying for the query on every
 * request would put the cost of the filter on the listing page's TTFB.
 */
const getAttractionsSeed = unstable_cache(
  async () => {
    const rows = await fetchAttractionRows();
    const attractions = rows.map(toClientAttraction);
    const categories = [...new Set(rows.map(a => a.category).filter(Boolean) as string[])].sort();
    return { attractions, categories };
  },
  ['attractions-seed'],
  { revalidate: 300 }
);

// Server Component
export default async function AttractionsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const rawCategory = params.category;
  const requested = requestedAttractionCategory(
    Array.isArray(rawCategory) ? rawCategory[0] : rawCategory
  );
  /*
   * THE CATEGORY IS RESOLVED ON THE SERVER, WITH THE SAME RESOLVER THE
   * CLIENT USES.
   *
   * `/attractions?category=water-sports` used to render the whole list —
   * the header dropdown links to exactly that shape, so every one of those
   * links silently showed all 37 attractions.
   *
   * The page is rendered PER REQUEST so the filtered cards are in the HTML
   * the crawler and the visitor receive. On a static route the query
   * parameter cannot reach the server at all, and a client-only filter would
   * leave the static HTML showing all 37 cards with a filter chip lit up —
   * the same "the shell and nothing else" failure /places had.
   */
  const { attractions, categories } = await getAttractionsSeed();

  /*
   * The resolver is given the categories that have ACTIVE rows. A category
   * that exists in the table but whose rows are all inactive resolves to
   * nothing, and the page says so instead of showing an empty chip.
   */
  const category = resolveAttractionCategory(requested, categories);

  // A category was asked for and could not be resolved to one we have:
  // show NOTHING, never the whole list. A "Desert Safari" link that renders
  // every attraction is a lie about what the page contains.
  const visible = requested && !category
    ? []
    : category
      ? attractions.filter(a => a.category === category)
      : attractions;

  return (
    <>
      <BreadcrumbSchema items={[
        { name: 'Home', url: 'https://www.bahrainnights.com' },
        { name: 'Attractions', url: 'https://www.bahrainnights.com/attractions' }
      ]} />
      <AttractionListSchema
        attractions={visible}
        pageTitle="Attractions & Experiences in Bahrain"
        pageDescription="Discover tours, water sports, and experiences in Bahrain"
        pageUrl={category
          ? `https://www.bahrainnights.com/attractions?category=${encodeURIComponent(category)}`
          : 'https://www.bahrainnights.com/attractions'}
      />
      <Suspense fallback={<AttractionsLoadingSkeleton />}>
        <AttractionsPageClient
          initialAttractions={attractions}
          categories={categories}
          initialCategory={category}
          categoryRequested={!!requested}
        />
      </Suspense>
    </>
  );
}

// Loading skeleton
function AttractionsLoadingSkeleton() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
      <div className="pt-32 pb-16 px-4">
        <div className="max-w-7xl mx-auto text-center">
          <div className="h-12 w-64 bg-white/10 rounded-lg mx-auto mb-4 animate-pulse" />
          <div className="h-6 w-96 bg-white/10 rounded-lg mx-auto mb-8 animate-pulse" />
          <div className="h-14 w-full max-w-2xl bg-white/10 rounded-2xl mx-auto animate-pulse" />
        </div>
      </div>
      <div className="px-4 pb-20">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="bg-white/5 rounded-2xl overflow-hidden animate-pulse">
              <div className="h-48 bg-white/10" />
              <div className="p-5 space-y-3">
                <div className="h-6 bg-white/10 rounded w-3/4" />
                <div className="h-4 bg-white/10 rounded w-full" />
                <div className="h-4 bg-white/10 rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * THE CATEGORY LABELS, FOR TITLES.
 *
 * The same map the nav uses, so a link called "Boat Tours" and a page
 * title called "Boat Tours" are the same words.
 */
const CATEGORY_TITLES: Record<string, string> = {
  'tours': 'Tours in Bahrain',
  'boat-tours': 'Boat Tours in Bahrain',
  'water-sports': 'Water Sports in Bahrain',
  'indoor-activities': 'Indoor Activities in Bahrain',
  'Family & Kids': 'Family & Kids Activities in Bahrain',
};

/**
 * METADATA IS PER CATEGORY.
 *
 * The static metadata this replaced canonicalised EVERY filtered view to
 * the unfiltered `/attractions` page — which told Google that the seven
 * category links in the header are duplicates and should not be indexed.
 * The nav links to those filters, so the site was actively telling the
 * crawler to ignore its own navigation.
 *
 * Now each category has its own title, description and a SELF canonical.
 * The canonical is the bare host with the query string — the URL returns
 * 200 directly (it is not a redirect), which is what makes a self
 * canonical a strong signal rather than a weak one.
 *
 * A category that resolves to NOTHING is `noindex, follow`. There is no
 * content there, so there is nothing to index; but the link should still
 * pass the crawler through to the rest of the page.
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}): Promise<Metadata> {
  const params = await searchParams;
  const raw = params.category;
  const requested = requestedAttractionCategory(
    Array.isArray(raw) ? raw[0] : raw
  );

  const { categories } = await getAttractionsSeed();
  const category = resolveAttractionCategory(requested, categories);

  const BASE = 'https://www.bahrainnights.com';
  const IMAGE = {
    url: `${BASE}/og-attractions.jpg`,
    width: 1200,
    height: 630,
    alt: 'Attractions in Bahrain',
  };

  // No category, or a category we cannot satisfy: the base page.
  if (!category) {
    const unsatisfiable = !!requested;
    return {
      title: 'Attractions & Experiences in Bahrain',
      description: 'Discover the best attractions and experiences in Bahrain, from pearl diving and boat trips to water sports and indoor activities.',
      keywords: ['Bahrain attractions', 'things to do in Bahrain', 'Bahrain tours', 'water sports Bahrain', 'pearl diving Bahrain', 'boat tours Bahrain', 'indoor activities Bahrain'],
      robots: unsatisfiable ? { index: false, follow: true } : undefined,
      openGraph: {
        title: 'Attractions & Experiences in Bahrain',
        description: 'Explore the best tours, water sports, and experiences in Bahrain',
        url: `${BASE}/attractions`,
        type: 'website',
        images: [IMAGE],
      },
      alternates: {
        canonical: `${BASE}/attractions`,
      },
      twitter: {
        card: 'summary_large_image',
        title: 'Attractions & Experiences in Bahrain',
        description: 'Discover the best attractions, tours, water sports, and experiences in Bahrain.',
      },
    };
  }

  const label = CATEGORY_TITLES[category] ?? category;
  const canonical = `${BASE}/attractions?category=${encodeURIComponent(category)}`;

  return {
    title: `${label}`,
    description: `Explore ${label.toLowerCase()} in Bahrain — book the best experiences, tours and activities with Bahrain Nights.`,
    keywords: [`${label} Bahrain`, 'Bahrain attractions', 'things to do in Bahrain'],
    openGraph: {
      title: `${label}`,
      description: `Explore ${label.toLowerCase()} in Bahrain with Bahrain Nights.`,
      url: canonical,
      type: 'website',
      images: [IMAGE],
    },
    alternates: {
      canonical,
    },
    twitter: {
      card: 'summary_large_image',
      title: `${label}`,
      description: `Explore ${label.toLowerCase()} in Bahrain with Bahrain Nights.`,
    },
  };
}
