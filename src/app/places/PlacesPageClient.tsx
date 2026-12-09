'use client';

import { useState, useMemo, useEffect, useRef, Suspense } from 'react';
import SurfaceSurpriseMe from '@/components/home/SurfaceSurpriseMe';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { Search, MapIcon, Grid3X3, X, Loader2 } from 'lucide-react';
import PlaceCategoryTabs, { PlaceCategory } from '@/components/places/PlaceCategoryTabs';
import PlaceFilters, { PlaceFiltersState } from '@/components/places/PlaceFilters';
import PlaceGrid from '@/components/places/PlaceGrid';
import { toSafeJsonLd } from '@/lib/json-ld';
import PlaceMapView from '@/components/places/PlaceMapView';
import TrendingPlaces from '@/components/places/TrendingPlaces';
import { Place, OpeningHours } from '@/components/places/PlaceCard';
import type { Venue } from '@/types/database';
import { PLACES_COUNTRIES, resolvePlacesCountry, venueCountry } from '@/lib/places-country';
import AdBanner from '@/components/ads/AdBanner';
import { useTranslation } from '@/lib/i18n';

// The page heading. Rendered by every branch of this component (loading,
// error and loaded) and by the Suspense fallback, so the served HTML always
// contains exactly one <h1>. Before this, the heading only existed inside the
// client-rendered "loaded" branch, which meant the server HTML shipped zero
// <h1> tags and Google had no page heading to index.
function PlacesHeading() {
  const { t } = useTranslation();
  return (
    <h1 className="text-3xl md:text-5xl font-black text-white mb-4">
      {t.places.hero.title}{' '}
      <span className="text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 via-orange-500 to-pink-500">
        {t.places.hero.titleHighlight}
      </span>
    </h1>
  );
}

// Convert database venue to Place type
function venueToPlace(venue: Venue): Place {
  // Extract hideHours from opening_hours if it exists
  const openingHours = (venue.opening_hours as OpeningHours & { hideHours?: boolean }) || {};
  const hideHours = openingHours.hideHours === true;

  return {
    id: venue.id,
    name: venue.name,
    slug: venue.slug,
    category: venue.category,
    subcategory: venue.subcategories || [],
    description: venue.description || '',
    address: venue.address,
    area: venue.area,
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
      : (venue.gallery || []),
    logo: venue.logo_url || '',
    upcomingEventsCount: 0,
    likeCount: venue.like_count || 0,
    is_featured: venue.is_featured || false,
    membership_tier: venue.membership_tier || 'free',
    country: venueCountry(venue),
  };
}

function PlacesPageContent({ initialVenues = [], initialCountryCounts = {} }: { initialVenues?: Venue[]; initialCountryCounts?: Record<string, number> }) {
  const { t } = useTranslation();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  // State
  /*
   * SEEDED FROM THE SERVER.
   *
   * These rows arrived with the page, so the grid AND the Surprise Me
   * control are in the FIRST PAINT. The client fetch below still runs, so
   * a country change re-reads the list.
   */
  const [venues, setVenues] = useState<Venue[]>(initialVenues);
  /*
   * LOADING STARTS FALSE WHEN THE SERVER ALREADY SENT THE ROWS.
   *
   * The server seeded the grid, so the first paint can show the places.
   * Starting in the loading state rendered a "Loading venues..." shell
   * over data that was already in the HTML — the seed was fetched, sent,
   * and then thrown away behind a spinner.
   *
   * With no seed (an error, or a page that could not reach the database)
   * the loading state is still correct, and the client fetch below sets it
   * again while it refreshes.
   */
  const [loading, setLoading] = useState(initialVenues.length === 0);
  const [error, setError] = useState<string | null>(null);

  // Read initial values from URL parameters
  const categoryParam = searchParams?.get('category') as PlaceCategory | null;
  const areaParam = searchParams?.get('area') ?? null;
  const countryParam = searchParams?.get('country') ?? null;
  const queryParam = searchParams?.get('q') ?? null;

  const [searchQuery, setSearchQuery] = useState(queryParam || '');
  const [selectedCategory, setSelectedCategory] = useState<PlaceCategory>(categoryParam || 'all');
  const [viewMode, setViewMode] = useState<'grid' | 'map'>('grid');
  /*
   * THE COUNTRY.
   *
   * Bahrain is the default. The selection lives in the URL (`?country=`) so
   * the view is shareable, survives a refresh and a back-button press, and
   * can be read by Surprise Me.
   */
  /**
   * THE COUNTRIES PLACES OFFERS.
   *
   * Exactly Bahrain, UAE and Saudi Arabia, as specified.
   *
   * A country with NO rows is shown DISABLED with its count of zero and a
   * title saying so, rather than being offered and leading the visitor to
   * an empty page. An empty state behind a prominent filter looks worse
   * than no filter at all.
   */
  const COUNTRY_OPTIONS = PLACES_COUNTRIES;

  /*
   * TRUE when the country was chosen — by the visitor, or carried in the
   * URL. The URL-sync effect below rebuilds the query string from scratch,
   * so without this it would wipe `?country=` on every mount.
   */
  const [countryExplicit, setCountryExplicit] = useState<boolean>(() => !!countryParam);

  const [country, setCountry] = useState<string>(() => resolvePlacesCountry(countryParam));
  const [countryCounts, setCountryCounts] = useState<Record<string, number>>(initialCountryCounts);


  /**
   * THE COUNTRY SELECTION IS WRITTEN TO THE URL.
   *
   * `?country=bahrain` — so the view is shareable, survives a refresh and a
   * back-button press, and Surprise Me can read the selection. Bahrain is
   * the default and is written explicitly, so the link is unambiguous.
   */
  const selectCountry = (next: string) => {
    setCountry(next);
    setCountryExplicit(true);
    const params = new URLSearchParams(searchParams?.toString() || '');
    params.set('country', next.toLowerCase().replace(/\s+/g, '-'));
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };
  const [filters, setFilters] = useState<PlaceFiltersState>({
    area: areaParam || 'all',
    features: [],
    sortBy: 'popular', // Default to popular (most liked)
  });

  // Fetch venues from API
  const firstFetch = useRef(true);
  useEffect(() => {
    async function fetchVenues() {
      try {
        /*
         * THE SPINNER IS ONLY FOR A LIST THAT IS NOT ON SCREEN.
         *
         * On the first run the server already sent the rows, so showing
         * "Loading venues..." would REPLACE real content with a spinner
         * for the length of one API round-trip. A later country change
         * does need the spinner — the list on screen is for another
         * country.
         */
        if (!firstFetch.current) setLoading(true);
        firstFetch.current = false;
        const params = new URLSearchParams({ sortBy: 'likes', limit: '100', includeCounts: 'true' });
        if (country) params.set('country', country);
        const response = await fetch(`/api/public/venues?${params.toString()}`);
        if (!response.ok) {
          throw new Error('Failed to fetch venues');
        }
        const data = await response.json();
        setVenues(data.venues || []);
        if (data.countryCounts) setCountryCounts(data.countryCounts);
      } catch (err) {
        console.error('Error fetching venues:', err);
        setError('Failed to load venues. Please try again.');
      } finally {
        setLoading(false);
      }
    }

    fetchVenues();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country]);

  // Convert venues to places
  const placesData = useMemo(() => venues.map(venueToPlace), [venues]);

  // Update state when URL params change
  useEffect(() => {
    if (categoryParam) {
      setSelectedCategory(categoryParam);
    }
    if (areaParam) {
      setFilters(prev => ({ ...prev, area: areaParam }));
    }
    if (queryParam) {
      setSearchQuery(queryParam);
    }
  }, [categoryParam, areaParam, queryParam]);

  // Calculate category counts
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: placesData.length };
    placesData.forEach((place) => {
      counts[place.category] = (counts[place.category] || 0) + 1;
    });
    return counts;
  }, [placesData]);

  const categories = [
    { category: 'all' as PlaceCategory, label: t.places.categories.all, count: counts('all'), icon: '🌟' },
    { category: 'restaurant' as PlaceCategory, label: t.places.categories.restaurants, count: counts('restaurant'), icon: '🍽️' },
    { category: 'cafe' as PlaceCategory, label: t.places.categories.cafes, count: counts('cafe'), icon: '☕' },
    { category: 'lounge' as PlaceCategory, label: t.places.categories.lounges, count: counts('lounge') + counts('bar'), icon: '🍸' },
    { category: 'nightclub' as PlaceCategory, label: t.places.categories.nightclubs, count: counts('nightclub'), icon: '🎵' },
    { category: 'beach-club' as PlaceCategory, label: t.places.categories.beachClubs, count: counts('beach-club'), icon: '🏖️' },
    { category: 'hotel' as PlaceCategory, label: t.places.categories.hotels, count: counts('hotel'), icon: '🏨' },
    { category: 'spa' as PlaceCategory, label: t.places.categories.spa, count: counts('spa'), icon: '💆' },
  ];

  function counts(cat: string): number {
    if (cat === 'lounge') {
      return (categoryCounts['lounge'] || 0);
    }
    if (cat === 'bar') {
      return (categoryCounts['bar'] || 0);
    }
    return categoryCounts[cat] || 0;
  }

  // Filter places
  const filteredPlaces = useMemo(() => {
    let result = [...placesData];

    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      result = result.filter(
        (place) =>
          place.name.toLowerCase().includes(query) ||
          place.subcategory.some((s) => s.toLowerCase().includes(query)) ||
          place.area.toLowerCase().includes(query) ||
          place.description.toLowerCase().includes(query)
      );
    }

    // Category filter
    if (selectedCategory !== 'all') {
      if (selectedCategory === 'lounge') {
        result = result.filter((place) => place.category === 'lounge' || place.category === 'bar');
      } else {
        result = result.filter((place) => place.category === selectedCategory);
      }
    }

    // Area filter
    if (filters.area !== 'all') {
      result = result.filter(
        (place) => place.area.toLowerCase() === filters.area.toLowerCase()
      );
    }

    // Features filter
    if (filters.features.length > 0) {
      result = result.filter((place) =>
        filters.features.every((f) => place.features.includes(f))
      );
    }

    // Sort - Featured venues always appear first, then by selected sort method
    // Within featured and non-featured groups, sort by likes if same category
    const sortByFeaturedThenLikes = (a: Place, b: Place) => {
      // Featured venues first
      if (a.is_featured && !b.is_featured) return -1;
      if (!a.is_featured && b.is_featured) return 1;
      // Within same featured status, sort by likes
      return (b.likeCount || 0) - (a.likeCount || 0);
    };

    switch (filters.sortBy) {
      case 'az':
        // For A-Z, still put featured first, then alphabetical
        result.sort((a, b) => {
          if (a.is_featured && !b.is_featured) return -1;
          if (!a.is_featured && b.is_featured) return 1;
          return a.name.localeCompare(b.name);
        });
        break;
      case 'newest':
        // For newest, featured first, then reverse order
        result.sort((a, b) => {
          if (a.is_featured && !b.is_featured) return -1;
          if (!a.is_featured && b.is_featured) return 1;
          return 0; // Keep original order for non-featured
        });
        break;
      case 'popular':
        // Featured first, then by likes
        result.sort(sortByFeaturedThenLikes);
        break;
      default:
        // Recommended: featured first, then by likes
        result.sort(sortByFeaturedThenLikes);
        break;
    }

    return result;
  }, [searchQuery, selectedCategory, filters, placesData]);

  // Trending places (top 3 by likes)
  const trendingPlaces = useMemo(() => {
    return [...placesData]
      .sort((a, b) => (b.likeCount || 0) - (a.likeCount || 0))
      .slice(0, 3);
  }, [placesData]);

  // New openings (last 3 added - sorted by newest)
  const newOpenings = useMemo(() => {
    return [...placesData].slice(0, 3);
  }, [placesData]);

  const clearFilters = () => {
    setFilters({
      area: 'all',
      features: [],
      sortBy: 'popular',
    });
  };

  // Update URL with filters
  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedCategory !== 'all') params.set('category', selectedCategory);
    if (filters.area !== 'all') params.set('area', filters.area);
    if (searchQuery) params.set('q', searchQuery);
    /*
     * THE COUNTRY MUST SURVIVE.
     *
     * This effect rebuilds the query string from scratch, so without this
     * line it would DROP `?country=` on every mount and on every filter
     * change — the selection would not survive a refresh, and Surprise Me
     * would lose the country it is supposed to honour.
     */
    if (countryExplicit && country) params.set('country', country.toLowerCase().replace(/\s+/g, '-'));

    const newUrl = params.toString()
      ? `${window.location.pathname}?${params.toString()}`
      : window.location.pathname;

    window.history.replaceState({}, '', newUrl);
  }, [selectedCategory, filters, searchQuery, country, countryExplicit]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 md:py-16 text-center">
          <PlacesHeading />
        </div>
        <div className="flex items-center justify-center min-h-[40vh]">
          <div className="text-center">
            <Loader2 className="w-12 h-12 text-yellow-400 animate-spin mx-auto mb-4" />
            <p className="text-gray-400">{t.places.loading}</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 md:py-16 text-center">
          <PlacesHeading />
        </div>
        <div className="flex items-center justify-center min-h-[40vh]">
          <div className="text-center">
            <p className="text-red-400 mb-4">{error}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-yellow-400 text-black rounded-lg hover:bg-yellow-500"
            >
              {t.places.tryAgain}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/*
        THE <head> THAT USED TO BE HERE IS GONE, AND IT WAS NEVER ALLOWED HERE.

        This component rendered a literal <head> element with its own <title>
        and <meta name="description">. Two things were wrong with it:

        1. A <head> is not a valid child of <body>. The HTML parser hoists it
           out, which moves the server-rendered page around before React ever
           hydrates it -- and that is what produced the React error #418
           ("text content does not match server-rendered HTML") on this page.
           React responded by discarding the server HTML and re-rendering the
           whole subtree in the browser.

        2. It duplicated metadata that `src/app/places/page.tsx` already
           exports, and the copy had gone STALE: the <title> here read
           "Best Restaurants, Lounges & Nightlife in Bahrain" while the real
           one had been updated to "Best Restaurants, Lounges, Cafes & Nightlife
           in Bahrain". The served page carried TWO <title> elements and TWO
           <meta name="description"> elements, and which one Google read
           depended on parser order.

        The metadata belongs to the server component that owns the route.
        It is already there, with the canonical, the Open Graph tags and the
        Twitter card. Nothing was lost by deleting this.
      */}

      <main className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
        {/* Hero Section */}
        <div className="relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-purple-500/10 via-pink-500/5 to-orange-500/10" />
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 md:py-16 relative">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-center mb-8"
            >
              <PlacesHeading />
              <p className="text-gray-400 text-lg max-w-2xl mx-auto">
                {t.places.hero.subtitle}
              </p>
            </motion.div>

            {/* Search Bar */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="max-w-2xl mx-auto"
            >
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="text"
                  placeholder={t.places.search.placeholder}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-12 pr-12 py-4 bg-white/5 border border-white/10 rounded-2xl text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-yellow-400/50 focus:border-transparent"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-4 top-1/2 -translate-y-1/2 p-1 hover:bg-white/10 rounded-full transition-colors"
                  >
                    <X className="w-4 h-4 text-gray-400" />
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        </div>

        {/* Main Content */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-12 md:pb-20">
          {/* Category Tabs */}
          <div className="mb-6">
            <PlaceCategoryTabs
              categories={categories}
              selectedCategory={selectedCategory}
              onCategoryChange={setSelectedCategory}
            />
          </div>

          {/*
           * THE COUNTRY SELECTOR.
           *
           * The visual pattern is the one from the homepage's international
           * row, so it does not look bolted on. The selection is stored in
           * the URL, so the view is shareable and Surprise Me can read it.
           */}
          <div className="mb-6">
            <div className="flex flex-wrap gap-2 md:gap-3">
              {COUNTRY_OPTIONS.map((option) => {
                const count = countryCounts[option.name] ?? 0;
                const selected = country === option.name;
                const unavailable = count === 0;
                return (
                  <button
                    type="button"
                    key={option.slug}
                    disabled={unavailable}
                    title={
                      unavailable
                        ? `No places in ${option.name} yet — we are adding them`
                        : `${count} place${count === 1 ? '' : 's'} in ${option.name}`
                    }
                    onClick={() => !unavailable && selectCountry(option.name)}
                    aria-pressed={selected}
                    className={`px-4 py-3 md:py-2 rounded-full transition-all duration-300 flex items-center gap-2 text-sm md:text-base touch-manipulation cursor-pointer select-none relative z-10 ${
                      unavailable
                        ? 'bg-gray-700/20 text-gray-500 cursor-not-allowed opacity-60'
                        : selected
                          ? 'bg-gradient-to-r from-purple-500 to-blue-500 text-white shadow-lg'
                          : 'bg-gray-700/50 text-gray-300 hover:bg-gray-600/50 active:bg-gray-500/50'
                    }`}
                  >
                    <span aria-hidden="true">{option.flag}</span>
                    <span>{option.name}</span>
                    <span className="text-xs opacity-70">({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
            <PlaceFilters
              filters={filters}
              onFilterChange={setFilters}
              onClearFilters={clearFilters}
            />

            {/* View Toggle */}
            <div className="flex items-center gap-2 bg-white/5 rounded-xl p-1">
              <button
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-yellow-400 text-black'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                <Grid3X3 className="w-4 h-4" />
                <span className="hidden sm:inline">{t.places.view.grid}</span>
              </button>
              <button
                onClick={() => setViewMode('map')}
                aria-label="Map view"
                aria-pressed={viewMode === 'map'}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                  viewMode === 'map'
                    ? 'bg-yellow-400 text-black'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                <MapIcon className="w-4 h-4" />
                <span className="hidden sm:inline">{t.places.view.map}</span>
              </button>
            </div>
          </div>

          {/* Results Count */}
          <div className="mb-6">
            <p className="text-gray-400">
              {t.places.results.showing} <span className="text-white font-semibold">{filteredPlaces.length}</span>{' '}
              {filteredPlaces.length === 1 ? t.places.results.place : t.places.results.places}
              {placesData.length > 0 && (
                <span className="ml-2 text-sm">
                  ({t.places.results.sortedByPopular})
                </span>
              )}
            </p>
          </div>

          {/* Ad Banner - Show category-specific ads */}
          <div className="mb-8">
            <AdBanner
              targetPage={
                selectedCategory === 'all' ? 'places' :
                selectedCategory === 'restaurant' ? 'restaurants' :
                selectedCategory === 'cafe' ? 'cafes' :
                selectedCategory === 'lounge' ? 'lounges' :
                selectedCategory === 'nightclub' ? 'nightclubs' :
                'places'
              }
              placement="banner"
              limit={5}
            />
          </div>

          {/* Empty State */}
          {placesData.length === 0 && !loading && (
            <div className="text-center py-20">
              <div className="text-6xl mb-4">🏢</div>
              <h3 className="text-xl font-semibold text-white mb-2">{t.places.emptyState.title}</h3>
              <p className="text-gray-400 mb-6">
                {t.places.emptyState.subtitle}
              </p>
              <a
                href="/register-venue"
                className="inline-block px-6 py-3 bg-gradient-to-r from-yellow-400 to-orange-500 text-black font-semibold rounded-xl hover:shadow-lg transition-all"
              >
                {t.places.emptyState.registerVenue}
              </a>
            </div>
          )}

          {/* Content */}
          {placesData.length > 0 && (
            <div className="flex gap-8">
              {/* Main Content */}
              <div className="flex-1">
                {viewMode === 'grid' ? (
                  <PlaceGrid places={filteredPlaces} selectedCategory={selectedCategory} />
                ) : (
                  <PlaceMapView places={filteredPlaces} />
                )}
              </div>

              {/* Sidebar (Desktop Only) */}
              {trendingPlaces.length > 0 && (
                <div className="hidden xl:block w-80 flex-shrink-0 space-y-6">
                  <TrendingPlaces
                    trending={trendingPlaces}
                    newOpenings={newOpenings}
                    tonightOffers={[]}
                  />

                  {/* Sidebar Ad - Show category-specific ads */}
                  <AdBanner
                    targetPage={
                      selectedCategory === 'all' ? 'places' :
                      selectedCategory === 'restaurant' ? 'restaurants' :
                      selectedCategory === 'cafe' ? 'cafes' :
                      selectedCategory === 'lounge' ? 'lounges' :
                      selectedCategory === 'nightclub' ? 'nightclubs' :
                      'places'
                    }
                    placement="sidebar"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* JSON-LD Structured Data */}
        {placesData.length > 0 && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: toSafeJsonLd({
                '@context': 'https://schema.org',
                '@type': 'WebPage',
                name: 'Best Restaurants, Lounges & Nightlife in Bahrain',
                description:
                  'Discover the best dining and nightlife spots in Bahrain. Explore top restaurants, cafes, lounges, and nightclubs.',
                url: 'https://www.bahrainnights.com/places',
                mainEntity: {
                  '@type': 'ItemList',
                  itemListElement: placesData.slice(0, 10).map((place, index) => ({
                    '@type': 'ListItem',
                    position: index + 1,
                    item: {
                      '@type': 'LocalBusiness',
                      name: place.name,
                      description: place.description,
                      address: {
                        '@type': 'PostalAddress',
                        addressLocality: place.area,
                        addressCountry: 'BH',
                      },
                      telephone: place.phone,
                      geo: place.latitude && place.longitude ? {
                        '@type': 'GeoCoordinates',
                        latitude: place.latitude,
                        longitude: place.longitude,
                      } : undefined,
                    },
                  })),
                },
              }),
            }}
          />
        )}
        {/*
         * SURPRISE ME — scoped to THIS surface's filtered set.
         *
         * The picker draws from `filteredPlaces`, so it respects every filter
         * the visitor has applied (category, area, search) and never offers a
         * place the page is not showing.
         */}
        <SurfaceSurpriseMe
          kind="places"
          country={country}
          options={filteredPlaces.map((place) => ({
            type: 'place' as const,
            id: place.id,
            title: place.name,
            slug: place.slug,
            image: place.images?.[0] || '',
            category: place.category || 'Venue',
            href: `/places/${place.slug}`,
            country: place.country || 'Bahrain',
          }))}
        />
      </main>
    </>
  );
}

// Loading fallback for Suspense
function PlacesPageLoading() {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 md:py-16 text-center">
        <PlacesHeading />
      </div>
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="text-center">
          <Loader2 className="w-12 h-12 text-yellow-400 animate-spin mx-auto mb-4" />
          <p className="text-gray-400">{t.places.loading}</p>
        </div>
      </div>
    </div>
  );
}

export default function PlacesPage({ initialVenues = [], initialCountryCounts = {} }: { initialVenues?: Venue[]; initialCountryCounts?: Record<string, number> }) {
  return (
    <Suspense fallback={<PlacesPageLoading />}>
      <PlacesPageContent initialVenues={initialVenues} initialCountryCounts={initialCountryCounts} />
    </Suspense>
  );
}
