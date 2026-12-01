'use client';

import { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import PremieraLiveCompanyLine from '@/components/PremieraLiveCompanyLine';
import Image from 'next/image';
// framer-motion removed for performance - using CSS animations instead
import { MapPin, Clock, Star, ChevronRight, ChevronDown, Menu, X, Play, Building2, LogIn } from 'lucide-react';
import { hasPlayableTrailer } from '@/lib/cinema/trailer';
import { displayTitleFor, isUsableImage } from '@/lib/cinema/film-identity';
import GlobalSearch from '@/components/search/GlobalSearch';
import { useTranslation } from '@/lib/i18n/TranslationContext';
import type { InternationalCountrySummary } from '@/lib/international-events';
import { cardClickHandler } from '@/lib/crawlable-card';
import { Movie } from '@/components/cinema/MovieCard';
import HeroVideo from '@/components/home/HeroVideo';
import Deferred from '@/components/common/Deferred';

// Lazy load below-fold components for faster initial load
const AdBanner = dynamic(() => import('@/components/ads/AdBanner'), {
  loading: () => <div className="h-[280px] md:h-[500px] bg-slate-800/50 rounded-2xl animate-pulse" />,
  ssr: false,
});

const SponsorsSection = dynamic(
  () => import('@/components/sponsors').then(mod => ({ default: mod.SponsorsSection })),
  { loading: () => null, ssr: false }
);

const NewsletterSignup = dynamic(
  () => import('@/components/newsletter').then(mod => ({ default: mod.NewsletterSignup })),
  { loading: () => null, ssr: false }
);

// Lazy load modals - only loaded when user interacts with movies
const MovieModal = dynamic(() => import('@/components/cinema/MovieModal'), {
  loading: () => null,
  ssr: false,
});

const TrailerModal = dynamic(() => import('@/components/cinema/TrailerModal'), {
  loading: () => null,
  ssr: false,
});

const InternationalEventsSection = dynamic(() => import('@/components/home/InternationalEventsSection'), {
  loading: () => <div className="h-[400px] bg-slate-800/50 rounded-2xl animate-pulse" />,
  ssr: false,
});

// Lazy load event modal - only loaded when user clicks on today's event
const EventModal = dynamic(() => import('@/components/events/EventModal'), {
  loading: () => null,
  ssr: false,
});

// Ad Banner - lazy loaded

// NEW UNIQUE FEATURES - Lazy load for performance
const HappeningNow = dynamic(() => import('@/components/home/HappeningNow'), {
  loading: () => null,
  ssr: false,
});

const SurpriseMe = dynamic(() => import('@/components/home/SurpriseMe'), {
  loading: () => null,
  ssr: false,
});

// Trending Section - lazy loaded
const TrendingSection = dynamic(() => import('@/components/home/TrendingSection'), {
  loading: () => <div className="h-[400px] bg-slate-800/50 rounded-2xl animate-pulse" />,
  ssr: false,
});

// Newsletter Popup - lazy loaded
const NewsletterPopup = dynamic(
  () => import('@/components/newsletter/NewsletterPopup').then(mod => ({ default: mod.NewsletterPopup })),
  { ssr: false }
);

// NEW FEATURE COMPONENTS - Feb 2025
// WeatherWidget removed for performance - nobody comes to BahrainNights for weather

// Tonight Quick View - Shows what's happening tonight with filters
const TonightQuickView = dynamic(() => import('@/components/home/TonightQuickView'), {
  loading: () => <div className="h-[300px] bg-slate-800/50 rounded-2xl animate-pulse" />,
  ssr: false,
});

// Category Showcase - Beautiful animated category cards
const CategoryShowcase = dynamic(() => import('@/components/home/CategoryShowcase'), {
  loading: () => <div className="h-[400px] bg-slate-800/50 rounded-2xl animate-pulse" />,
  ssr: false,
});

const FavoritesBar = dynamic(() => import('@/components/home/FavoritesBar'), {
  loading: () => null,
  ssr: false,
});

// Import types for new features
import type { HappeningNowEvent } from '@/components/home/HappeningNow';
import type { SurpriseOption } from '@/components/home/SurpriseMe';

// Animation variants removed - using CSS animations for performance

// Navigation menu data - moved to component to use translations

// Movie type for the cinema section (full data for modal)
export interface HomepageMovie {
  id: string;
  title: string;
  slug: string;
  poster_url: string | null;
  backdrop_url: string | null;
  tmdb_rating: number | null;
  genre: string[];
  duration_minutes: number | null;
  language: string | null;
  release_date: string | null;
  is_now_showing: boolean;
  synopsis: string | null;
  trailer_url: string | null;
  /**
   * The bare YouTube key of the trailer.
   *
   * The sync stores the trailer as a key, and `trailer_url` as the full watch
   * URL. The key is preferred by the launcher, because the shared predicate
   * turns a key into a playable video id directly.
   */
  trailer_key: string | null;
  movie_cast: string[];
  scraped_from: string[];
  /**
   * The film's per-cinema booking URLs (only present for films that have a
   * verified per-film page at a cinema). See
   * `src/lib/cinema/booking-urls.ts`.
   */
  booking_urls?: Record<string, string>;
}

// Today event type for "Happening Today" section
export interface TodayEvent {
  id: string;
  title: string;
  slug: string;
  venue: string;
  time: string;
  image: string;
  category: string;
  date: string;
  affiliate_url?: string | null;
  booking_url?: string | null;
  source_url?: string | null;
}

// Import EventData type for modal
import type { EventData } from '@/components/events/EventModal';

// Helper to convert TodayEvent to EventData format for modal
function convertTodayEventToEventData(event: TodayEvent): EventData {
  // Use affiliate_url if available, fallback to booking_url, then source_url, then event page
  const affiliateUrl = event.affiliate_url || event.booking_url || event.source_url || `/events/${event.slug}`;
  return {
    id: event.id,
    title: event.title,
    description: null,
    price: null,
    price_currency: '',
    image_url: event.image,
    cover_url: event.image,
    venue_name: event.venue,
    location: event.venue,
    category: event.category,
    start_date: event.date,
    start_time: event.time?.includes(':') ? event.time : null,
    affiliate_url: affiliateUrl,
  };
}

// Helper to convert HappeningNowEvent to EventData format for modal
function convertHappeningNowEventToEventData(event: HappeningNowEvent): EventData {
  // Use affiliate_url if available, fallback to booking_url, then source_url, then event page
  const affiliateUrl = event.affiliate_url || event.booking_url || event.source_url || `/events/${event.slug}`;
  return {
    id: event.id,
    title: event.title,
    description: null,
    price: null,
    price_currency: '',
    image_url: event.cover_url,
    cover_url: event.cover_url,
    venue_name: event.venue_name,
    location: event.venue_name,
    category: event.category,
    start_date: event.date,
    start_time: event.time?.includes(':') ? event.time : null,
    end_time: event.end_time?.includes(':') ? event.end_time : null,
    affiliate_url: affiliateUrl,
  };
}

// International event type for homepage section
export interface HomepageInternationalEvent {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  category: string;
  venue_name: string | null;
  date: string;
  time: string | null;
  start_date: string | null;
  start_time: string | null;
  end_date: string | null;
  featured_image: string | null;
  cover_url: string | null;
  affiliate_url: string | null;
  country: string;
  city: string | null;
}

// Helper to convert homepage movie data to Movie format for modal
function convertToMovieFormat(movie: HomepageMovie): Movie {
  /*
   * THE RUNTIME.
   *
   * A missing runtime is not "0min" and not "N/A" — it is unknown, and the
   * element is left out entirely. This is the same rule the cinema page
   * uses; see src/app/cinema/page.tsx.
   */
  const durationMins = movie.duration_minutes || 0;
  const hasDuration = durationMins > 0;
  const hours = Math.floor(durationMins / 60);
  const mins = durationMins % 60;
  const durationStr = !hasDuration
    ? ''
    : hours > 0
      ? `${hours}h ${mins}min`
      : `${mins}min`;

  /*
   * THE COVER.
   *
   * These two helpers used to return '/images/movie-placeholder.jpg' and
   * '/images/backdrop-placeholder.jpg' when a film had no artwork. Neither
   * file exists in /public, so every such film rendered a 404 as a broken
   * image where the cover should be. That is every newly added movie: the
   * sync writes a poster_url and leaves backdrop_url null.
   *
   * A placeholder path is also a TRUTHY string, which made MovieModal's own
   * `movie.backdrop || movie.poster` fallback dead code on this path — the
   * homepage overrode it with a broken image instead.
   *
   * So: return '' when there is no usable image, and let the caller decide.
   * The backdrop falls back to the poster — a film with no cover of its own
   * is covered by its poster, which is the behaviour that was there before.
   *
   * The guard is isUsableImage from @/lib/cinema/film-identity, the same one
   * the cinema page uses, so the page, the card, the hero and the modal
   * cannot disagree about what counts as artwork.
   */
  const getPosterUrl = (url: string | null): string => {
    if (!isUsableImage(url)) return '';
    if (url!.startsWith('http')) return url!;
    return `https://image.tmdb.org/t/p/w500${url}`;
  };

  const getBackdropUrl = (url: string | null): string => {
    if (!isUsableImage(url)) return '';
    if (url!.startsWith('http')) return url!;
    return `https://image.tmdb.org/t/p/w1280${url}`;
  };

  const poster = getPosterUrl(movie.poster_url);
  // No cover of its own? The poster IS the cover.
  const backdrop = getBackdropUrl(movie.backdrop_url) || poster;

  return {
    id: movie.id,
    // The display title: an explicit alias wins over the stored spelling, so
    // a mangled title and its twin show the same, correct name.
    title: displayTitleFor(movie.title),
    slug: movie.slug,
    poster: poster,
    // False when there is no usable poster artwork, so the modal renders a
    // branded fallback instead of an image with an empty src.
    hasPoster: !!poster,
    backdrop: backdrop,
    rating: movie.tmdb_rating || 0,
    genres: movie.genre || [],
    duration: durationStr,
    language: movie.language || 'English',
    releaseDate: movie.release_date ? new Date(movie.release_date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }) : undefined,
    isNowShowing: movie.is_now_showing,
    synopsis: movie.synopsis || '',
    /*
     * THE TRAILER.
     *
     * `trailer_key` is the bare YouTube key the sync stores; `trailer_url` is
     * the full watch URL. The key is preferred, because the key is what the
     * sync always writes, and the launcher needs a value the shared
     * predicate can turn into a playable video id.
     */
    trailerUrl: movie.trailer_key || movie.trailer_url || '',
    cast: movie.movie_cast || [],
    scrapedFrom: movie.scraped_from || [],
    bookingUrls: movie.booking_urls || undefined,
  };
}

// Trending data types
interface TrendingVenue {
  id: string;
  name: string;
  slug: string;
  category: string;
  area: string;
  rating: number;
  image_url: string | null;
  view_count: number;
}

interface TrendingEvent {
  id: string;
  title: string;
  slug: string;
  venue_name: string;
  date: string;
  cover_url: string | null;
  view_count: number;
}

interface HomePageClientProps {
  initialMovies: HomepageMovie[];
  initialStats: { events: number; venues: number; cinema: number; offers: number; explore: number; attractions: number; blog: number };
  initialTodayEvents: TodayEvent[];
  initialInternationalEvents: HomepageInternationalEvent[];
  initialInternationalCountries?: InternationalCountrySummary[];
  initialHappeningNowEvents: HappeningNowEvent[];
  initialSurpriseData: { events: SurpriseOption[], places: SurpriseOption[], attractions: SurpriseOption[] };
  initialTrendingData?: { venues: TrendingVenue[], events: TrendingEvent[] };
  initialLiveEventCounts?: { local: number; international: number };
}

export default function HomePageClient({ initialMovies, initialStats, initialTodayEvents, initialInternationalEvents, initialInternationalCountries, initialHappeningNowEvents, initialSurpriseData, initialTrendingData, initialLiveEventCounts }: HomePageClientProps) {
  const { t } = useTranslation();

  // International dropdown — built dynamically from real data, sorted by event count (desc)
  // Countries with ≥1 upcoming international event appear here.
  // If initialInternationalCountries is not available (e.g. during development), fall back gracefully.
  const internationalDropdownItems = [
    { name: t.nav.allInternational || 'All International Events', icon: '🎭', href: '/international' },
    ...(initialInternationalCountries || []).map(country => ({
      name: country.name,
      icon: country.flag,
      href: `/international/${country.code}`,
    })),
    { name: 'View All International', icon: '🌍', href: '/international' },
  ];

  // Navigation menu data with translations
  const menuItems = [
    {
      name: t.nav.attractions,
      icon: '🎢',
      href: '/attractions',
      dropdown: [
        { name: t.nav.allAttractions, icon: '🎯', href: '/attractions' },
        { name: t.nav.tours, icon: '🗺️', href: '/attractions?category=tour' },
        { name: t.nav.waterSports, icon: '🏄', href: '/attractions?category=water-sports' },
        { name: t.nav.indoorActivities, icon: '🎮', href: '/attractions?category=indoor' },
        { name: t.nav.sightseeing, icon: '🏛️', href: '/attractions?category=sightseeing' },
        { name: t.nav.boatTours, icon: '⛵', href: '/attractions?category=boat-tour' },
        { name: t.nav.desertSafari, icon: '🏜️', href: '/attractions?category=desert-safari' },
      ]
    },
    {
      name: t.nav.events,
      icon: '🎭',
      href: '/events',
      dropdown: [
        { name: t.nav.todaysEvents, icon: '📅', href: '/events?filter=today' },
        { name: t.nav.thisWeekend, icon: '🗓️', href: '/events?filter=weekend' },
        { name: t.nav.concertsLiveMusic, icon: '🎵', href: '/events?category=concerts' },
        { name: t.nav.familyKids, icon: '👨‍👩‍👧‍👦', href: '/events?category=family' },
        { name: t.nav.culturalArts, icon: '🎨', href: '/events?category=cultural' },
        { name: t.nav.sports, icon: '⚽', href: '/events?category=sports' },
        { name: t.nav.fullCalendar, icon: '📆', href: '/events/calendar' },
      ]
    },
    {
      name: 'Artists',
      icon: '🎤',
      href: '/artists',
      dropdown: [
        { name: 'All Artists', icon: '🎭', href: '/artists' },
        { name: 'DJs', icon: '🎧', href: '/artists?category=dj' },
        { name: 'Musicians', icon: '🎸', href: '/artists?category=instrumentalist' },
        { name: 'Vocalists', icon: '🎤', href: '/artists?category=vocalist' },
        { name: 'Bands', icon: '🎵', href: '/artists?category=band' },
        { name: 'Performers', icon: '💃', href: '/artists?category=performer' },
        { name: 'Book Entertainment', icon: '📋', href: '/artists' },
      ]
    },
    {
      name: t.nav.diningNightlife,
      icon: '🍽️',
      href: '/places',
      dropdown: [
        { name: t.nav.restaurants, icon: '🍴', href: '/places?category=restaurant' },
        { name: t.nav.cafesCoffeeShops, icon: '☕', href: '/places?category=cafe' },
        { name: t.nav.loungesBars, icon: '🍸', href: '/places?category=lounge' },
        { name: t.nav.nightclubs, icon: '🎶', href: '/places?category=nightclub' },
        { name: t.nav.beachPoolClubs, icon: '🏖️', href: '/places?category=beach-club' },
        { name: t.nav.viewAllPlaces, icon: '📍', href: '/places' },
      ]
    },
    {
      name: t.nav.cinema,
      icon: '🎬',
      href: '/cinema',
      dropdown: [
        { name: t.nav.nowShowing, icon: '🎞️', href: '/cinema?filter=now-showing' },
        { name: t.nav.comingSoon, icon: '🔜', href: '/cinema?filter=coming-soon' },
      ]
    },
    {
      name: t.nav.offers,
      icon: '🏷️',
      href: '/offers',
      dropdown: [
        { name: t.nav.ladiesNights, icon: '👠', href: '/offers?type=ladies-night' },
        { name: t.nav.brunches, icon: '🥂', href: '/offers?type=brunch' },
        { name: t.nav.happyHours, icon: '🍻', href: '/offers?type=happy-hour' },
        { name: t.nav.specialDeals, icon: '💎', href: '/offers?type=special' },
      ]
    },
    {
      name: t.nav.explore,
      icon: '🧭',
      href: '/explore',
      dropdown: [
        { name: t.nav.shoppingMarkets, icon: '🛍️', href: '/explore/shopping' },
        { name: t.nav.spasWellness, icon: '💆', href: '/explore/spas' },
        { name: t.nav.hotelsStaycations, icon: '🏨', href: '/explore/hotels' },
        { name: t.nav.kidsActivities || 'Kids Activities', icon: '👶', href: '/explore/kids' },
        { name: t.nav.toursExperiences || 'Tours & Experiences', icon: '🗺️', href: '/tours' },
      ]
    },
    {
      name: t.nav.international || 'International',
      icon: '🌍',
      href: '/international',
      dropdown: internationalDropdownItems,
    }
  ];

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [mobileAccordion, setMobileAccordion] = useState<string | null>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const [showAds, setShowAds] = useState(false); // Defer ads for performance

  // Data from server - no loading needed!
  const [movies] = useState<HomepageMovie[]>(initialMovies);
  const [stats] = useState(initialStats);
  const [todayEvents] = useState<TodayEvent[]>(initialTodayEvents);

  // Movie modal states
  const [selectedMovie, setSelectedMovie] = useState<Movie | null>(null);
  const [isMovieModalOpen, setIsMovieModalOpen] = useState(false);
  const [trailerMovie, setTrailerMovie] = useState<Movie | null>(null);
  const [isTrailerModalOpen, setIsTrailerModalOpen] = useState(false);

  // Event modal states (for Happening Today and Happening Now)
  const [selectedEvent, setSelectedEvent] = useState<TodayEvent | null>(null);
  const [selectedHappeningNowEvent, setSelectedHappeningNowEvent] = useState<HappeningNowEvent | null>(null);
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);

  // Handler for Happening Now event clicks
  const handleHappeningNowEventClick = (event: HappeningNowEvent) => {
    setSelectedHappeningNowEvent(event);
    setSelectedEvent(null); // Clear other event type
    setIsEventModalOpen(true);
  };

  const handleMovieClick = (movie: HomepageMovie) => {
    const convertedMovie = convertToMovieFormat(movie);
    setSelectedMovie(convertedMovie);
    setIsMovieModalOpen(true);
  };

  const handleTrailerClick = (movie: Movie) => {
    setTrailerMovie(movie);
    setIsTrailerModalOpen(true);
  };

  // Optimized scroll handler with throttling
  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          setIsScrolled(window.scrollY > 50);
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = () => setActiveDropdown(null);
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  // Defer ads loading for better initial page performance
  useEffect(() => {
    const timer = setTimeout(() => setShowAds(true), 1500);
    return () => clearTimeout(timer);
  }, []);

  // Data - ads are now fetched via AdBanner component

  // Categories with real counts from API - ordered and filtered to hide empty categories
  const allCategories = [
    { icon: "🎢", name: t.categories.attractions, description: t.categories.attractionsDesc, count: stats.attractions, color: "from-teal-500 to-emerald-500", href: "/attractions", countLabel: t.categories.listings },
    { icon: "🎭", name: t.categories.events, description: t.categories.eventsDesc, count: stats.events, color: "from-purple-500 to-pink-500", href: "/events", countLabel: t.categories.listings },
    { icon: "🎤", name: "Artists", description: "Book entertainment for your event", count: 33, color: "from-amber-500 to-orange-500", href: "/artists", countLabel: "artists" },
    { icon: "📝", name: t.categories.blog, description: t.categories.blogDesc, count: stats.blog, color: "from-rose-500 to-pink-500", href: "/regional", countLabel: t.categories.articles },
    { icon: "🍽️", name: t.categories.dining, description: t.categories.diningDesc, count: stats.venues, color: "from-orange-500 to-red-500", href: "/places", countLabel: t.categories.listings },
    { icon: "🎬", name: t.categories.cinema, description: t.categories.cinemaDesc, count: stats.cinema, color: "from-blue-500 to-cyan-500", href: "/cinema", countLabel: t.categories.listings },
    { icon: "🏷️", name: t.categories.offers, description: t.categories.offersDesc, count: stats.offers, color: "from-green-500 to-emerald-500", href: "/offers", countLabel: t.categories.listings },
    { icon: "🧭", name: t.categories.explore, description: t.categories.exploreDesc, count: stats.explore, color: "from-indigo-500 to-purple-500", href: "/explore", countLabel: t.categories.listings }
  ];
  // Filter out categories with 0 listings
  const categories = allCategories.filter(category => category.count > 0);



  // Auto-advance slider - handled by AdBanner component now

  // Quick filter buttons with direct page links (not search)
  const quickFilters = [
    { label: `🎢 ${t.categories.attractions}`, href: '/attractions' },
    { label: `🎭 ${t.home.quickFilters.events}`, href: '/events' },
    { label: `🎤 Artists`, href: '/artists' },
    { label: `🍽️ ${t.home.quickFilters.dining}`, href: '/places' },
    { label: `🎬 ${t.home.quickFilters.cinema}`, href: '/cinema' },
    { label: `🛍️ Shopping`, href: '/explore/shopping' },
    { label: `🌍 Regional`, href: '/regional' },
  ];

  return (
    <div className="bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-white min-h-screen">
      {/* CSS Background Effect */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-1/2 -left-1/2 w-full h-full bg-gradient-to-br from-purple-600/20 via-transparent to-transparent rounded-full blur-3xl animate-pulse" />
        <div className="absolute -bottom-1/2 -right-1/2 w-full h-full bg-gradient-to-tl from-cyan-600/20 via-transparent to-transparent rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }} />
      </div>

      {/* Navigation */}
      <nav className={`fixed top-0 w-full z-[70] transition-all duration-300 ${isScrolled ? 'bg-slate-950/95 backdrop-blur-xl border-b border-white/10 shadow-xl shadow-black/20' : ''}`}>
        <div className="w-full px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-20">
            {/* Logo */}
            <div className="flex items-center gap-3 flex-shrink-0">
              <Link href="/" className="flex items-center">
                <span
                  className="text-2xl lg:text-3xl font-black bg-gradient-to-r from-yellow-500 via-amber-400 to-yellow-600 bg-clip-text text-transparent"
                  style={{ filter: 'drop-shadow(0 0 8px rgba(217, 119, 6, 0.4))' }}
                >
                  Bahrain Nights
                </span>
              </Link>
            </div>

            {/* Desktop Navigation - Centered */}
            <div className="hidden lg:flex items-center space-x-1">
              {menuItems.map((item) => (
                <div
                  key={item.name}
                  className="relative pb-2"
                  onMouseEnter={() => setActiveDropdown(item.name)}
                  onMouseLeave={() => setActiveDropdown(null)}
                >
                  <button
                    className={`nav-item-glow flex items-center space-x-1.5 px-4 py-2.5 rounded-lg text-white hover:text-white transition-all duration-200 group ${activeDropdown === item.name ? 'text-white' : ''}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="text-lg">{item.icon}</span>
                    <span className="font-medium">{item.name}</span>
                    <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${activeDropdown === item.name ? 'rotate-180' : ''}`} />
                  </button>

                  {/* Desktop Dropdown - CSS animations instead of framer-motion */}
                  {activeDropdown === item.name && (
                    <div
                      className="absolute top-full left-0 w-64 bg-slate-900/98 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl shadow-black/50 overflow-hidden animate-dropdown-in"
                    >
                      <div className="py-2">
                        {item.dropdown.map((subItem, index) => (
                          <Link
                            key={subItem.name}
                            href={subItem.href}
                            className="flex items-center space-x-3 px-4 py-3 hover:bg-white/5 transition-colors group"
                            style={{ animationDelay: `${index * 30}ms` }}
                          >
                            <span className="text-xl group-hover:scale-110 transition-transform duration-200">{subItem.icon}</span>
                            <span className="text-gray-300 group-hover:text-white transition-colors">{subItem.name}</span>
                          </Link>
                        ))}
                      </div>
                      <div className="border-t border-white/10 p-3">
                        <Link
                          href={item.href}
                          className="flex items-center justify-center space-x-2 py-2 text-yellow-500 hover:text-yellow-400 font-medium transition-colors"
                        >
                          <span>{t.nav.viewAll} {item.name}</span>
                          <ChevronRight className="w-4 h-4" />
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Right Side Actions */}
            <div className="hidden lg:flex items-center space-x-2">
              <GlobalSearch variant="navbar" />
              <Link
                href="/register-venue"
                className="flex items-center space-x-1.5 bg-yellow-500 text-black px-3 py-2 rounded-full text-sm font-semibold hover:shadow-lg hover:shadow-orange-500/25 hover:scale-105 transition-all duration-200"
              >
                <Building2 className="w-4 h-4" />
                <span>{t.nav.registerVenue}</span>
              </Link>
              <Link
                href="/venue-portal/login"
                className="flex items-center space-x-1.5 text-gray-400 hover:text-white px-2 py-2 text-xs transition-all duration-200"
              >
                <LogIn className="w-3 h-3" />
                <span>{t.nav.login}</span>
              </Link>
            </div>

            {/* Mobile Menu Button */}
            <button
              className="lg:hidden text-white p-2 hover:bg-white/5 rounded-lg transition-colors"
              data-testid="mobile-menu-button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile Menu - CSS animation */}
        {mobileMenuOpen && (
          <div
            className="lg:hidden bg-slate-900/98 backdrop-blur-xl border-t border-white/10 max-h-[calc(100vh-5rem)] overflow-y-auto animate-slide-down"
            data-testid="mobile-menu"
          >
              <div className="px-4 py-4 space-y-1">
                {menuItems.map((item) => (
                  <div key={item.name} className="border-b border-white/5 last:border-0">
                    {/* Accordion Header */}
                    <button
                      onClick={() => setMobileAccordion(mobileAccordion === item.name ? null : item.name)}
                      className="w-full flex items-center justify-between py-4 text-left"
                    >
                      <div className="flex items-center space-x-3">
                        <span className="text-2xl">{item.icon}</span>
                        <span className="text-lg font-medium text-white">{item.name}</span>
                      </div>
                      <ChevronDown
                        className={`w-5 h-5 text-gray-400 transition-transform duration-300 ${mobileAccordion === item.name ? 'rotate-180 text-yellow-500' : ''}`}
                      />
                    </button>

                    {/* Accordion Content - CSS animation */}
                    {mobileAccordion === item.name && (
                      <div className="overflow-hidden animate-accordion-open">
                        <div className="pb-4 pl-4 space-y-1">
                          {item.dropdown.map((subItem) => (
                            <Link
                              key={subItem.name}
                              href={subItem.href}
                              className="flex items-center space-x-3 py-3 px-4 rounded-xl hover:bg-white/5 transition-colors"
                              onClick={() => setMobileMenuOpen(false)}
                            >
                              <span className="text-xl">{subItem.icon}</span>
                              <span className="text-gray-300">{subItem.name}</span>
                            </Link>
                          ))}
                          <Link
                            href={item.href}
                            className="flex items-center space-x-2 py-3 px-4 text-yellow-500 font-medium"
                            onClick={() => setMobileMenuOpen(false)}
                          >
                            <span>{t.nav.viewAll}</span>
                            <ChevronRight className="w-4 h-4" />
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {/* Mobile CTA */}
                <div className="pt-4 space-y-3">
                  <Link
                    href="/register-venue"
                    className="w-full flex items-center justify-center space-x-2 bg-yellow-500 text-black px-6 py-4 rounded-xl font-semibold"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Building2 className="w-5 h-5" />
                    <span>{t.footer.registerYourVenue}</span>
                  </Link>
                  <Link
                    href="/venue-portal/login"
                    className="w-full flex items-center justify-center space-x-2 text-gray-400 hover:text-white text-sm py-2"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{t.footer.venueLogin}</span>
                  </Link>
                </div>
              </div>
            </div>
          )}
      </nav>

      {/* Hero Section with Video Background */}
      <section className="relative pt-32 pb-32 px-4 min-h-[600px] md:min-h-[700px]">
        {/* Hero media — poster everywhere, video on desktop only and only
            after load. See src/components/home/HeroVideo.tsx for why the
            video must not be on the critical path. */}
        <HeroVideo
          posterSrc="/header-poster-v3.jpg"
          webmSrc="/header-720p-v4.webm"
          mp4Src="/header-720p-v4.mp4"
          posterAlt="Bahrain Nights — events, nightlife and cinema in Bahrain"
        />

        <div className="relative z-10 max-w-7xl mx-auto text-center">
          {/* Hero content - CSS animations instead of framer-motion for faster load */}
          <div
            className="inline-block mb-6 px-6 py-3 bg-white/5 backdrop-blur-sm rounded-full border border-white/10 hover:border-orange-400/50 transition-colors animate-fade-in-up"
          >
            <span className="text-sm text-gray-300 flex items-center gap-2">
              <span className="text-xl">🇧🇭</span>
              {t.home.hero.tagline}
            </span>
          </div>

          <h1
            className="text-4xl md:text-6xl lg:text-7xl font-black mb-6 leading-tight drop-shadow-2xl animate-fade-in-up animation-delay-100"
          >
            <span
              className="bg-gradient-to-r from-yellow-500 via-amber-400 to-yellow-600 bg-clip-text text-transparent"
              style={{
                filter: 'drop-shadow(0 0 20px rgba(217, 119, 6, 0.5)) drop-shadow(0 0 40px rgba(180, 83, 9, 0.3)) drop-shadow(0 4px 12px rgba(0, 0, 0, 0.6))'
              }}
            >
              {t.home.hero.title}
            </span>
          </h1>

          <p
            className="text-xl md:text-2xl text-gray-200 mb-10 max-w-2xl mx-auto drop-shadow-lg animate-fade-in animation-delay-200"
            style={{ textShadow: '0 2px 8px rgba(0, 0, 0, 0.8)' }}
          >
            {t.home.hero.subtitle} •
            <span className="text-white font-semibold"> {initialLiveEventCounts?.local || stats.events || 0} local events</span> •
            <span className="text-white font-semibold">{initialLiveEventCounts?.international || initialInternationalEvents.length || 0} Events in GCC and UK</span>
          </p>

          {/* Intro copy — visible descriptive text for search engines */}
          <p
            className="text-base md:text-lg text-gray-300 mb-8 max-w-2xl mx-auto drop-shadow-lg animate-fade-in animation-delay-250"
            style={{ textShadow: '0 2px 8px rgba(0, 0, 0, 0.8)' }}
          >
            Bahrain Nights is your guide to events, dining, cinema and nightlife across the Kingdom of Bahrain. Discover what&apos;s on tonight, this weekend, and beyond.
          </p>

          {/* Search Bar */}
          <div
            className="max-w-2xl mx-auto animate-fade-in-up animation-delay-300"
          >
            <GlobalSearch
              variant="hero"
              placeholder={t.home.hero.searchPlaceholder}
            />

            {/* Quick Filters - Neon Glow Category Buttons */}
            <div className="flex flex-wrap justify-center gap-3 mt-8">
              {quickFilters.map(filter => (
                <Link
                  key={filter.label}
                  href={filter.href}
                  className="px-6 py-3 rounded-full text-sm font-medium hover:scale-105 active:scale-98 transition-transform category-btn-neon"
                >
                  {filter.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Regional Disruption Notice - below hero */}

      {/* Premium Ad Slider - Deferred loading for performance */}
      {showAds && (
        <section className="relative z-10 px-4 mt-6 mb-10 md:mb-20">
          <div className="max-w-7xl mx-auto">
            <AdBanner
              targetPage="homepage"
              placement="slider"
              limit={5}
              className="h-[280px] md:h-[500px]"
            />
          </div>
        </section>
      )}

      {/* 🆕 HAPPENING NOW - Real-time events with countdown (UNIQUE FEATURE!) */}
      {initialHappeningNowEvents && initialHappeningNowEvents.length > 0 && (
        <Deferred minHeight={420}>
          <HappeningNow 
            events={initialHappeningNowEvents} 
            onEventClick={handleHappeningNowEventClick}
          />
        </Deferred>
      )}

      {/* 🆕 TONIGHT QUICK VIEW - Expandable section with what's on tonight */}
      {initialHappeningNowEvents && initialHappeningNowEvents.length > 0 && (
        <TonightQuickView 
          events={initialHappeningNowEvents.map(e => ({
            id: e.id,
            title: e.title,
            slug: e.slug,
            venue_name: e.venue_name,
            time: e.time,
            cover_url: e.cover_url,
            category: e.category,
            affiliate_url: `/events/${e.slug}`
          }))} 
          onEventClick={(event) => {
            const happeningEvent = initialHappeningNowEvents.find(e => e.id === event.id);
            if (happeningEvent) {
              handleHappeningNowEventClick(happeningEvent);
            }
          }}
        />
      )}

      {/* Cinema Section - NO LOADING STATE! Data pre-fetched on server */}
      <section className="px-4 mb-12 md:mb-24">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between mb-10">
            <h2 className="text-3xl md:text-5xl font-bold">🎬 {t.home.sections.nowShowing}</h2>
            <Link href="/cinema" className="text-yellow-500 hover:text-yellow-400 flex items-center space-x-2 transition-colors group">
              <span className="font-medium">{t.home.sections.viewAll}</span>
              <ChevronRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </Link>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {movies.length > 0 ? (
              movies.map((movie, index) => (
                <div
                  key={movie.id}
                  onClick={() => handleMovieClick(movie)}
                  className="group relative rounded-2xl overflow-hidden cursor-pointer block hover:scale-[1.02] transition-transform duration-200"
                >
                  <Image
                    src={movie.poster_url?.startsWith('http') ? movie.poster_url : movie.poster_url ? `https://image.tmdb.org/t/p/w500${movie.poster_url}` : 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=300&h=450&fit=crop'}
                    alt={movie.title}
                    width={300}
                    height={450}
                    className="w-full h-[280px] md:h-[450px] object-cover group-hover:scale-105 transition-transform duration-300"
                    sizes="(max-width: 768px) 50vw, 25vw"
                    priority={index < 2}
                    loading={index < 2 ? 'eager' : 'lazy'}
                  />
                  {/*
                    The play buttons.

                    Rendered only when the trailer can ACTUALLY PLAY — the
                    same predicate the trailer modal uses. A truthy but
                    unplayable trailer used to render a button that opened a
                    black box reading "Trailer not available".
                  */}
                  {hasPlayableTrailer(movie.trailer_key || movie.trailer_url) && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTrailerClick(convertToMovieFormat(movie));
                      }}
                      className="absolute top-2 right-2 md:hidden p-4 bg-black/80 backdrop-blur-sm rounded-full text-yellow-500 active:bg-pink-500 active:text-black transition-all duration-150 z-10 touch-manipulation"
                      aria-label={`Play ${movie.title} trailer`}
                    >
                      <Play className="w-6 h-6 fill-current" />
                    </button>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                    <div className="absolute bottom-0 left-0 right-0 p-6">
                      <h3 className="font-bold text-xl mb-2">{movie.title}</h3>
                      {movie.tmdb_rating && (
                        <div className="flex items-center space-x-2 text-yellow-500">
                          <Star className="w-5 h-5 fill-current" />
                          <span className="text-lg font-semibold">{movie.tmdb_rating.toFixed(1)}</span>
                        </div>
                      )}
                      {/* Play trailer button - hover only on desktop */}
                      {hasPlayableTrailer(movie.trailer_key || movie.trailer_url) && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTrailerClick(convertToMovieFormat(movie));
                          }}
                          className="mt-3 hidden md:flex items-center gap-2 px-4 py-2 bg-yellow-500 text-black rounded-full font-medium hover:bg-yellow-400 transition-colors"
                        >
                          <Play className="w-4 h-4 fill-current" />
                          {t.movieModal.watchTrailer}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              // No movies fallback
              <div className="col-span-4 text-center py-12">
                <p className="text-gray-400">No movies currently showing. Check back soon!</p>
                <Link href="/cinema" className="text-yellow-500 hover:text-yellow-400 mt-2 inline-block">Browse all movies →</Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Upcoming Events */}
      <section className="px-4 mb-12 md:mb-24">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between mb-10">
            <h2 className="text-3xl md:text-5xl font-bold flex items-center gap-3">
              🔥 {t.home.sections.upcomingEvents || 'Upcoming Events'}
            </h2>
            <Link href="/events" className="text-yellow-500 hover:text-yellow-400 flex items-center space-x-2 transition-colors group">
              <span className="font-medium">{t.home.sections.viewAll}</span>
              <ChevronRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </Link>
          </div>

          <div className="mb-4 flex gap-4">
            <Link href="/tonight" className="text-sm text-purple-400 hover:text-purple-300 flex items-center gap-1 transition-colors">
              🌙 Tonight in Bahrain
            </Link>
            <Link href="/events/this-weekend" className="text-sm text-pink-400 hover:text-pink-300 flex items-center gap-1 transition-colors">
              📅 This Weekend
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {todayEvents.length > 0 ? (
              todayEvents.map(event => (
                <a
                  key={event.id}
                  href={`/events/${event.slug}`}
                  onClick={(e) => {
                    cardClickHandler(e, () => {
                      setSelectedEvent(event);
                      setIsEventModalOpen(true);
                    });
                  }}
                  className="group relative bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl overflow-hidden cursor-pointer hover:border-orange-400/50 hover:scale-[1.02] transition-all duration-200 block"
                >
                  <div className="relative h-72 overflow-hidden">
                    <Image src={event.image} alt={event.title} fill sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 25vw" className="object-cover group-hover:scale-105 transition-transform duration-300" loading="lazy" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                    <div className="absolute top-4 right-4 px-4 py-1.5 bg-yellow-500 text-black text-xs font-bold rounded-full">
                      {event.category}
                    </div>
                    <div className="absolute bottom-0 left-0 right-0 p-6">
                      <h3 className="text-xl font-bold mb-3 line-clamp-2">{event.title}</h3>
                      <div className="flex items-center justify-between text-sm text-gray-300">
                        <div className="flex items-center space-x-2">
                          <MapPin className="w-4 h-4 text-yellow-500" />
                          <span className="truncate max-w-[100px]">{event.venue}</span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Clock className="w-4 h-4 text-yellow-500" />
                          <span>{event.time}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </a>
              ))
            ) : (
              <div className="col-span-4 text-center py-12">
                <p className="text-gray-400">More events coming soon!</p>
                <Link href="/events" className="text-yellow-500 hover:text-yellow-400 mt-2 inline-block">Browse all events →</Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 🆕 CATEGORY SHOWCASE - Beautiful animated category cards with 3D effects */}
      <CategoryShowcase stats={stats} />

      {/* Trending This Week Section */}
      {initialTrendingData && (initialTrendingData.venues.length > 0 || initialTrendingData.events.length > 0) && (
        <section className="px-4 mb-12 md:mb-24">
          <div className="max-w-7xl mx-auto">
            <Deferred minHeight={400}>
              <TrendingSection 
                venues={initialTrendingData.venues} 
                events={initialTrendingData.events} 
              />
            </Deferred>
          </div>
        </section>
      )}

      {/* 🆕 YOUR FAVORITES - Shows saved items from localStorage */}
      <FavoritesBar />

      {/* International Events Section - After Trending */}
      {initialInternationalEvents && initialInternationalEvents.length > 0 && (
        <Deferred minHeight={400}>
          <InternationalEventsSection events={initialInternationalEvents} />
        </Deferred>
      )}

      {/* Sponsors Section */}
      <Deferred minHeight={300}>
        <SponsorsSection />
      </Deferred>

      {/* Newsletter Section */}
      <section className="mb-12 md:mb-24">
        <Deferred minHeight={300}>
          <NewsletterSignup 
            variant="premium"
            title="Be the First to Know"
            description="Weekly newsletter launching soon — get exclusive updates on events, dining, and nightlife in Bahrain."
            source="homepage"
          />
        </Deferred>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 px-4 py-16">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-6 gap-10 mb-10">
            <div className="md:col-span-2">
              <div
                className="text-3xl font-black bg-gradient-to-r from-yellow-500 via-amber-400 to-yellow-600 bg-clip-text text-transparent mb-4"
                style={{ filter: 'drop-shadow(0 0 8px rgba(217, 119, 6, 0.4))' }}
              >
                Bahrain Nights
              </div>
              <p className="text-gray-400 mb-6">{t.footer.tagline}</p>
              <div className="flex space-x-4">
                <a href="https://www.instagram.com/bh.nights" target="_blank" rel="noopener noreferrer" className="w-10 h-10 bg-white/5 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors">
                  <span className="text-xl">📸</span>
                </a>
                <a href="https://facebook.com/BahrainNights" target="_blank" rel="noopener noreferrer" className="w-10 h-10 bg-white/5 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors">
                  <span className="text-xl">👤</span>
                </a>
              </div>
            </div>
            {[
              { title: t.footer.events, links: [{ name: t.footer.todaysEvents, href: '/events?filter=today' }, { name: t.footer.thisWeekend, href: '/events?filter=weekend' }, { name: t.footer.concerts, href: '/events?category=concerts' }, { name: t.footer.fullCalendar, href: '/events/calendar' }] },
              { title: t.footer.dining, links: [{ name: t.footer.restaurants, href: '/places?category=restaurant' }, { name: t.footer.cafes, href: '/places?category=cafe' }, { name: t.footer.nightlife, href: '/places?category=nightclub' }, { name: t.footer.viewAll, href: '/places' }] },
              { title: 'Explore', links: [{ name: 'Blog & Guides', href: '/blogs' }, { name: 'Regional Events', href: '/regional' }, { name: '🇧🇭 Bahrain', href: '/regional/places-to-go/bahrain' }, { name: '🇦🇪 UAE', href: '/regional/places-to-go/uae' }, { name: '🇸🇦 Saudi Arabia', href: '/regional/places-to-go/saudi-arabia' }, { name: '🎥 Premiera Live', href: 'https://www.premieralive.com', external: true }] },
              { title: t.footer.forBusinesses, links: [{ name: t.footer.registerYourVenue, href: '/register-venue' }, { name: t.footer.venueLogin, href: '/venue-portal/login' }, { name: t.footer.listYourEvent, href: '/list-event' }, { name: t.footer.advertise, href: '/advertise' }, { name: t.footer.contact, href: '/contact' }] }
            ].map(section => (
              <div key={section.title}>
                <h3 className="font-bold text-lg mb-4">{section.title}</h3>
                <ul className="space-y-3 text-gray-400">
                  {section.links.map(link => (
                    <li key={link.name} className="hover:text-white hover:translate-x-1 transition-all duration-200">
                      {link.external ? (
                        <a href={link.href} target="_blank" rel="noopener noreferrer">{link.name}</a>
                      ) : (
                        <Link href={link.href}>{link.name}</Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="pt-10 border-t border-white/10 text-center text-gray-400">
            <p>{t.footer.copyright}</p>
            <p className="mt-3">
              <Link href="https://www.premieralive.com" target="_blank" rel="noopener noreferrer" className="text-amber-500 hover:underline">
                A Premiera Live company
              </Link>
            </p>
          </div>
        </div>
      </footer>

      {/* Movie Detail Modal — mounted only while open, so its chunk is not
          fetched on page load. */}
      {isMovieModalOpen && (
        <MovieModal
          movie={selectedMovie}
          isOpen={isMovieModalOpen}
          onClose={() => setIsMovieModalOpen(false)}
          onTrailerClick={() => {
            if (selectedMovie) {
              setTrailerMovie(selectedMovie);
              setIsTrailerModalOpen(true);
            }
          }}
        />
      )}

      {/* Trailer Modal — same: mounted only while open. */}
      {isTrailerModalOpen && (
        <TrailerModal
          isOpen={isTrailerModalOpen}
          onClose={() => setIsTrailerModalOpen(false)}
          title={trailerMovie?.title || ''}
          trailerUrl={trailerMovie?.trailerUrl || ''}
        />
      )}

      {/* Today Event Modal */}
      {selectedEvent && (
        <EventModal
          event={convertTodayEventToEventData(selectedEvent)}
          isOpen={isEventModalOpen}
          onClose={() => {
            setIsEventModalOpen(false);
            setSelectedEvent(null);
          }}
        />
      )}

      {/* Happening Now Event Modal */}
      {selectedHappeningNowEvent && (
        <EventModal
          event={convertHappeningNowEventToEventData(selectedHappeningNowEvent)}
          isOpen={isEventModalOpen}
          onClose={() => {
            setIsEventModalOpen(false);
            setSelectedHappeningNowEvent(null);
          }}
        />
      )}

      {/* 🆕 SURPRISE ME - Random picker floating button (UNIQUE FEATURE!) */}
      <SurpriseMe 
        events={initialSurpriseData.events}
        places={initialSurpriseData.places}
        attractions={initialSurpriseData.attractions}
      />

      {/* Newsletter Popup - 30 sec delay OR 50% scroll */}
      <NewsletterPopup delayMs={30000} scrollThreshold={50} />

    </div>
  );
}
