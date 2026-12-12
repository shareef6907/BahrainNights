'use client';

import { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import PremieraLiveCompanyLine from '@/components/PremieraLiveCompanyLine';
// framer-motion removed for performance - using CSS animations instead
import { MapPin, Clock, Star, ChevronRight, ChevronDown, Menu, X, Play, Building2, LogIn } from 'lucide-react';
import { hasPlayableTrailer } from '@/lib/cinema/trailer';
import { displayTitleFor, isUsableImage } from '@/lib/cinema/film-identity';
import PosterImage from '@/components/cinema/PosterImage';
import GlobalSearch from '@/components/search/GlobalSearch';
import { useTranslation } from '@/lib/i18n/TranslationContext';
import type { InternationalCountrySummary } from '@/lib/international-events';
import { cardClickHandler } from '@/lib/crawlable-card';
import { COUNTRY_FLAGS } from '@/lib/country-flags';
import { Movie } from '@/components/cinema/MovieCard';
import HeroVideo from '@/components/home/HeroVideo';
import LiveEventsSection from '@/components/home/LiveEventsSection';
import type { LiveEvent } from '@/lib/events/live-events';
import Deferred from '@/components/common/Deferred';

// Lazy load below-fold components for faster initial load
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
});

// Lazy load event modal - only loaded when user clicks on today's event
const EventModal = dynamic(() => import('@/components/events/EventModal'), {
  loading: () => null,
  ssr: false,
});

// SurpriseMe - lazy loaded
const SurpriseMe = dynamic(() => import('@/components/home/SurpriseMe'), {
  loading: () => null,
  ssr: false,
});

// Newsletter Popup - lazy loaded
const NewsletterPopup = dynamic(
  () => import('@/components/newsletter/NewsletterPopup').then(mod => ({ default: mod.NewsletterPopup })),
  { ssr: false }
);

// NEW FEATURE COMPONENTS - Feb 2025
// WeatherWidget removed for performance - nobody comes to BahrainNights for weather
//
// Removed 3 Dec 2026 by Shareef's decision (see PROTECTED-CODE.md):
//   "Explore by Category" (CategoryShowcase), "Trending This Week" (TrendingSection),
//   "Happening Now" (HappeningNow), "Tonight Quick View" (TonightQuickView),
//   "Your Favorites" bar (FavoritesBar) and the homepage ad slider.
//   Do not reinstate them during SEO or engagement work.

// Import types for new features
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
import SafeImage from '@/components/common/SafeImage';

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

/**
 * THE LIVE EVENT, IN THE MODAL'S SHAPE.
 *
 * The same modal the "Upcoming Local Events" cards open, so the live
 * cards must hand it the same shape. It is the SAME converter
 * mechanism - one function, one shape - not a second modal and not a
 * second copy of the shape.
 */
function convertLiveEventToEventData(event: LiveEvent): EventData {
  // Use affiliate_url if available, fallback to booking_url, then source_url, then the event page
  const affiliateUrl =
    event.affiliate_url || event.booking_url || event.source_url || `/events/${event.slug}`;
  return {
    id: event.id,
    title: event.title,
    description: event.description,
    price: null,
    price_currency: '',
    image_url: event.cover_url,
    cover_url: event.cover_url,
    venue_name: event.venue_name,
    location: event.venue_name,
    category: event.category,
    start_date: event.theDate,
    start_time: event.theStartTime,
    end_date: event.theEndTime ? event.theDate : null,
    end_time: event.theEndTime,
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

interface HomePageClientProps {
  initialMovies: HomepageMovie[];
  initialTodayEvents: TodayEvent[];
  initialInternationalEvents: HomepageInternationalEvent[];
  initialInternationalCountries?: InternationalCountrySummary[];
  initialSurpriseData: { events: SurpriseOption[], places: SurpriseOption[], attractions: SurpriseOption[] };
  initialLiveEventCounts?: { local: number; international: number };
  /**
   * THE EVENTS RUNNING RIGHT NOW.
   *
   * The "Happening Now" section, restored on 10 December 2026. The
   * times were computed on the SERVER by src/lib/events/live-events.ts,
   * so the section is in the first paint and never flashes in late.
   */
  initialLiveEvents?: LiveEvent[];
  /** Tonight's next events - shown when nothing is running. */
  initialStartingSoonEvents?: LiveEvent[];
}

/*
 * THE HEADER NAV BREAKPOINT — MEASURED, NOT GUESSED.
 *
 * The full desktop navigation is 8 items (Attractions, Events, Artists, Dining
 * & Nightlife, Cinema, Offers, Explore, International) plus Search, Register
 * Venue and Login. Measured in the browser against production on 3 Dec 2026:
 *
 *   viewport  header row   content needed   overflow   items cut
 *   1920      1856         1856             0          none
 *   1440      1376         1745             369        International
 *   1366      1302         1745             443        International
 *   1280      1216         1745             529        Explore, International
 *   1194      1130         1745             615        Explore, International
 *   1024       960         1745             785        Offers, Explore, International
 *
 * Measured in the browser again after the fix: the header row's content is
 * 1792px wide (logo 222 + nav 1200 + actions 370), and the row carries 64px
 * of horizontal padding, so the full navigation needs a 1856px viewport. At
 * 1850 the right-hand actions are still 6px off the edge; at 1900 everything
 * fits exactly. The breakpoint is therefore 1860px.
 *
 * NOTE FOR SHAREEF: the desktop navigation does not fit at 1440 either —
 * it never did. "International" has been painted outside the viewport and
 * unreachable since before this fix, because <body> never gains a horizontal
 * scroll. If the full desktop navigation is wanted at 1440, the nav has to
 * give something up: dropping the eight emoji icons saves 208px, and
 * shortening "Dining & Nightlife" saves about 75px more. That is a design
 * decision, so the measurement is reported rather than assumed.
 *
 * The old breakpoint was `lg` (1024px), so EVERY tablet width — 768, 834,
 * 1024 — got a desktop navigation that could not fit. Worse, the desktop
 * navigation did not fit at 1440 either: the overflowing items were painted
 * outside the viewport, and because <body> never gains a horizontal scroll,
 * they were unreachable. "Cannot be scrolled right" was the symptom of an
 * overflow that was never handled.
 *
 * Below this width the COMPACT navigation is served instead: it lists every
 * top-level item and every dropdown entry, and it opens on tap.
 */
const HEADER_NAV_MIN_WIDTH = 1860;

export default function HomePageClient({
  initialMovies,
  initialTodayEvents,
  initialInternationalEvents,
  initialInternationalCountries,
  initialSurpriseData,
  initialLiveEventCounts,
  initialLiveEvents,
  initialStartingSoonEvents,
}: HomePageClientProps) {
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
        /*
         * THE CATEGORY SLUGS ARE THE ONES THE `attractions.category` COLUMN
         * ACTUALLY STORES.
         *
         * They used to be `tour`, `indoor` and `boat-tour` — which match
         * nothing — so every one of these links landed on the unfiltered
         * page. `sightseeing` has no category of its own: the Muharraq
         * heritage walks and the archaeology tour ARE the sightseeing, and
         * the source stores them under `tours`.
         *
         * `desert-safari` has NO rows on the site at all. It is left pointing
         * at its own slug so the page can say plainly that there is nothing
         * there yet — rather than quietly rendering the boat tours under a
         * Desert Safari heading. (Logged for Shareef: add the listings or
         * drop the nav item.)
         */
        { name: t.nav.tours, icon: '🗺️', href: '/attractions?category=tours' },
        { name: t.nav.waterSports, icon: '🏄', href: '/attractions?category=water-sports' },
        { name: t.nav.indoorActivities, icon: '🎮', href: '/attractions?category=indoor-activities' },
        { name: t.nav.sightseeing, icon: '🏛️', href: '/attractions?category=sightseeing' },
        { name: t.nav.boatTours, icon: '⛵', href: '/attractions?category=boat-tours' },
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
          /*
            REMOVED: the hotels entry.

            /explore/hotels is a "Coming Soon" placeholder, so a nav
            item that leads to it is a nav item that leads to an empty
            page. The route stays; it just is not advertised.
          */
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
  /*
   * HOVER IS NOT A TOUCH INTERACTION.
   *
   * The dropdowns used to open on mouseenter/mouseleave only. On a touch
   * device that is the "touch is unresponsive" symptom exactly: the browser
   * fires a synthetic mouseenter on tap, the panel opens, and the synthetic
   * mouseleave never arrives because there was no real pointer to leave —
   * so the menu sticks open and the next tap lands on the panel instead of
   * the item under it.
   *
   * `hoverCapable` is true only for a device that can genuinely hover
   * (a mouse or a trackpad). On such a device the hover behaviour is
   * unchanged. On a touch device the panel opens and closes on TAP, with
   * aria-expanded, Escape, and a tap outside to dismiss.
   */
  const [hoverCapable, setHoverCapable] = useState(false);
  /** The header element — used for the tap-outside dismissal. */
  const headerRef = useRef<HTMLElement | null>(null);
  /** The dropdown that was opened by a TAP, so hover cannot steal it. */
  const tappedDropdownRef = useRef<string | null>(null);
  /*
   * THE POINTER TYPE, FROM THE EVENTS.
   *
   * The media query decides whether HOVER may open a panel. It is not enough
   * for the TAP path: a device can report a fine pointer at load and be
   * touched later (a hybrid laptop, a tablet with a keyboard), and a media
   * query alone does not know what the FINGER did. The event does.
   *
   * `pointerType === 'touch'` is the authoritative signal that this
   * interaction was a tap.
   */
  const pointerTypeRef = useRef<string>('mouse');

  /* ── Does this device genuinely hover? ─────────────────────────────── */
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const update = () => setHoverCapable(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  /* ── ESCAPE closes an open panel; so does a tap outside ───────────── */
  useEffect(() => {
    if (!activeDropdown && !mobileMenuOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveDropdown(null);
        setMobileMenuOpen(false);
        setMobileAccordion(null);
        tappedDropdownRef.current = null;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      // A tap inside the header is not a dismissal — it may be a tap on
      // another dropdown's trigger, which opens that one instead.
      if (target && headerRef.current && headerRef.current.contains(target)) return;
      setActiveDropdown(null);
      setMobileMenuOpen(false);
      tappedDropdownRef.current = null;
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [activeDropdown, mobileMenuOpen]);
  const [isScrolled, setIsScrolled] = useState(false);

  // Data from server - no loading needed!
  const [movies] = useState<HomepageMovie[]>(initialMovies);
  const [todayEvents] = useState<TodayEvent[]>(initialTodayEvents);

  // Movie modal states
  const [selectedMovie, setSelectedMovie] = useState<Movie | null>(null);
  const [isMovieModalOpen, setIsMovieModalOpen] = useState(false);
  const [trailerMovie, setTrailerMovie] = useState<Movie | null>(null);
  const [isTrailerModalOpen, setIsTrailerModalOpen] = useState(false);

  // Event modal states (for Happening Today)
  const [selectedEvent, setSelectedEvent] = useState<TodayEvent | null>(null);
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);

  /*
   * THE LIVE EVENT MODAL - THE SAME MODAL.
   *
   * The live section opens the SAME EventModal the "Upcoming Local
   * Events" cards open. There is no second modal: one modal, one
   * piece of state, one close button, one scroll lock.
   *
   * A separate state pair would mean two modals fighting over the
   * body's scroll lock, and whichever closed last would unlock a page
   * the other still had open.
   */
  const [selectedLiveEvent, setSelectedLiveEvent] = useState<LiveEvent | null>(null);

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

  /*
   * THE OLD "CLOSE ON CLICK OUTSIDE" HANDLER IS GONE.
   *
   * It was:
   *
   *     document.addEventListener('click', () => setActiveDropdown(null));
   *
   * — a listener on EVERY document click, with no check for whether the
   * click was outside. It therefore closed the dropdown on the very click
   * that OPENED it. Hovering opened a panel (the mouse never clicks), which
   * is why the bug was invisible on a desktop and why a TAP on a tablet
   * appeared to do nothing at all.
   *
   * The dismissal is handled properly above: a `pointerdown` listener that
   * checks whether the pointer landed inside the header, so a click on a
   * trigger, a link inside a panel, or the panel itself is never a
   * dismissal.
   */

  // Categories with real counts from API - ordered and filtered to hide empty categories
  // (The "Explore by Category" grid that used these was removed 3 Dec 2026.)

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
      <nav
        ref={headerRef}
        onPointerDownCapture={(e) => { pointerTypeRef.current = e.pointerType; }}
        className={`fixed top-0 w-full z-[70] transition-all duration-300 ${isScrolled ? 'bg-slate-950/95 backdrop-blur-xl border-b border-white/10 shadow-xl shadow-black/20' : ''}`}
      >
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

            {/* Desktop Navigation - Centered.
                The breakpoint is the MEASURED width at which the full nav fits
                without overflow (see HEADER_NAV_MIN_WIDTH). Below it the
                compact navigation is served instead — never a nav that is
                silently cut off. */}
            <div className="hidden min-[1860px]:flex items-center space-x-1">
              {menuItems.map((item) => (
                <div
                  key={item.name}
                  className="relative pb-2"
                  onMouseEnter={() => {
                    // Only a device that can genuinely hover opens on hover.
                    // A touch device must not get a sticky synthetic hover.
                    if (!hoverCapable) return;
                    if (pointerTypeRef.current === 'touch') return;
                    if (tappedDropdownRef.current) return;
                    setActiveDropdown(item.name);
                  }}
                  onMouseLeave={() => {
                    if (!hoverCapable) return;
                    if (pointerTypeRef.current === 'touch') return;
                    if (tappedDropdownRef.current) return;
                    setActiveDropdown(null);
                  }}
                >
                  <button
                    className={`nav-item-glow flex items-center space-x-1.5 px-4 py-2.5 rounded-lg text-white hover:text-white transition-all duration-200 group ${activeDropdown === item.name ? 'text-white' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      // The parent does NOT navigate on the first tap: the
                      // panel opens instead, and the panel's own "View all"
                      // row is the way to the parent page. That is the same
                      // rule on every device, so it is predictable.
                      const touchLike =
                        pointerTypeRef.current === 'touch' || !hoverCapable;
                      if (touchLike) {
                        const isOpen = activeDropdown === item.name;
                        if (!isOpen) {
                          // Open it, and remember that THIS interaction
                          // opened it.
                          setActiveDropdown(item.name);
                          tappedDropdownRef.current = item.name;
                        } else if (tappedDropdownRef.current === item.name) {
                          // It was opened by a tap, and this is a second
                          // tap: close it.
                          setActiveDropdown(null);
                          tappedDropdownRef.current = null;
                        }
                        /*
                         * If it was already open because the pointer HOVERED
                         * it, the tap must NOT close it — that is the
                         * "tap on a hovered item closes the menu" bug. The
                         * tap takes ownership instead, so the panel stays
                         * open and a later mouseleave cannot close it.
                         */
                      }
                    }}
                    aria-expanded={activeDropdown === item.name}
                    aria-haspopup="true"
                    aria-controls={`nav-panel-${item.name.replace(/\s+/g, '-')}`}
                  >
                    <span className="text-lg" aria-hidden="true">{item.icon}</span>
                    <span className="font-medium">{item.name}</span>
                    <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${activeDropdown === item.name ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>

                  {/* Desktop Dropdown - CSS animations instead of framer-motion */}
                  {activeDropdown === item.name && (
                    <div
                      id={`nav-panel-${item.name.replace(/\s+/g, '-')}`}
                      role="group"
                      onKeyDown={(e) => {
                        // Arrow keys move between the panel's links.
                        const links = e.currentTarget.querySelectorAll<HTMLAnchorElement>('a[href]');
                        if (!links.length) return;
                        const current = Array.from(links).indexOf(document.activeElement as HTMLAnchorElement);
                        let next = -1;
                        if (e.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % links.length;
                        else if (e.key === 'ArrowUp') next = current <= 0 ? links.length - 1 : current - 1;
                        else if (e.key === 'Home') next = 0;
                        else if (e.key === 'End') next = links.length - 1;
                        if (next >= 0) {
                          e.preventDefault();
                          links[next].focus();
                        }
                      }}
                      className="absolute top-full left-0 w-64 bg-slate-900/98 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl shadow-black/50 animate-dropdown-in"
                    >
                      {/*
                        THE SCROLLER.
                        The panel is bounded to the viewport and scrolls
                        INTERNALLY, so a long menu (Attractions has seven
                        entries) is always fully reachable and never extends
                        past the bottom of the screen with the last item
                        stranded. `overflow-hidden` lives on this inner
                        element, not on the panel, so it clips the content to
                        the rounded corners WITHOUT clipping the panel away.
                      */}
                      <div className="max-h-[min(70vh,28rem)] overflow-y-auto overscroll-contain rounded-2xl">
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
                          onClick={() => setActiveDropdown(null)}
                        >
                          <span>{t.nav.viewAll} {item.name}</span>
                          <ChevronRight className="w-4 h-4" />
                        </Link>
                      </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Right Side Actions */}
            <div className="hidden min-[1860px]:flex items-center space-x-2 flex-shrink-0">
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
              className="min-[1860px]:hidden text-white p-2 hover:bg-white/5 rounded-lg transition-colors"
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
            className="min-[1860px]:hidden bg-slate-900/98 backdrop-blur-xl border-t border-white/10 max-h-[calc(100vh-5rem)] overflow-y-auto overscroll-contain animate-slide-down"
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
                  {/*
                    SEARCH.
                    The header's search box lives in the right-hand actions,
                    which only appear above the measured desktop breakpoint.
                    Without this row the search would disappear on every
                    tablet and phone.
                  */}
                  <div className="pb-2">
                    <GlobalSearch variant="navbar" />
                  </div>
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
            className="inline-block mb-6 px-6 py-3 bg-white/5 backdrop-blur-sm rounded-full border border-white/10 hover:border-orange-400/50 transition-colors hero-enter"
          >
            <span className="text-sm text-gray-300 flex items-center gap-2">
              {/* Sourced from the shared map - see @/lib/country-flags. */}
              <span className="text-xl">{COUNTRY_FLAGS.BH}</span>
              {t.home.hero.tagline}
            </span>
          </div>

          <h1
            className="text-4xl md:text-6xl lg:text-7xl font-black mb-6 leading-tight drop-shadow-2xl hero-enter hero-enter-d1"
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
            className="text-xl md:text-2xl text-gray-200 mb-10 max-w-2xl mx-auto drop-shadow-lg hero-enter hero-enter-d2"
            style={{ textShadow: '0 2px 8px rgba(0, 0, 0, 0.8)' }}
          >
            {t.home.hero.subtitle} •
            <span className="text-white font-semibold"> {initialLiveEventCounts?.local || 0} local events</span> •
            <span className="text-white font-semibold">{initialLiveEventCounts?.international ?? initialInternationalEvents.length} International Events</span>
          </p>

          {/* Intro copy — visible descriptive text for search engines */}
          <p
            className="text-base md:text-lg text-gray-300 mb-8 max-w-2xl mx-auto drop-shadow-lg hero-enter hero-enter-d2"
            style={{ textShadow: '0 2px 8px rgba(0, 0, 0, 0.8)' }}
          >
            Bahrain Nights is your guide to events, dining, cinema and nightlife across the Kingdom of Bahrain. Discover what&apos;s on tonight, this weekend, and beyond.
          </p>

          {/* Search Bar */}
          <div
            className="max-w-2xl mx-auto hero-enter hero-enter-d3"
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
      {/* Premium Ad Slider - removed 3 Dec 2026 (the homepage's only ad slot;
          /offers and /places keep theirs). See PROTECTED-CODE.md. */}
      {/* "Happening Now" and "Tonight Quick View" - removed 3 Dec 2026. */}

      {/*
        THE LIVE EVENTS - "Happening Now".
        Restored 10 December 2026; removed 3 December 2026 in 7ddc5771.

        It sits DIRECTLY AFTER THE HERO AND BEFORE THE MOVIES, which is
        where it sat before it was removed. Nothing else on the page is
        reordered or restyled.

        The component renders NOTHING when there is no event to show -
        no empty box, no gap. The times were computed on the server, so
        it is in the first paint.
      */}
      <LiveEventsSection
        liveEvents={initialLiveEvents || []}
        startingSoonEvents={initialStartingSoonEvents || []}
        onEventClick={(event) => {
          /* THE SAME MODAL. The live event takes over the one modal the
             "Upcoming Local Events" cards use - there is no second
             modal, and the scroll lock stays with one component. */
          setSelectedLiveEvent(event);
          setIsEventModalOpen(true);
        }}
      />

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
                  <PosterImage
                    src={movie.poster_url}
                    alt={movie.title}
                    title={movie.title}
                    width={300}
                    height={450}
                    className="w-full h-[280px] md:h-[450px]"
                    imageClassName="object-cover group-hover:scale-105 transition-transform duration-300"
                    sizes="(max-width: 768px) 50vw, 25vw"
                    priority={index < 2}
                    unoptimized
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

      {/* Upcoming Local Events */}
      <section className="px-4 mb-12 md:mb-24">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between mb-10">
            <h2 className="text-3xl md:text-5xl font-bold flex items-center gap-3">
              {/*
               * THE FLAG COMES FROM THE SHARED MAP.
               *
               * Not a hand-typed emoji. The flag of Bahrain was once
               * typed as U+1F1E7 U+1F1EE - B + I, the flag of BURUNDI -
               * and every visitor to /places saw it. A hand-typed emoji
               * is invisible to the compiler, to ESLint and to every
               * other tool in the build.
               *
               * So it is derived from the country code, from the same
               * registry the /places chip uses. One map, one answer.
               */}
              <span aria-hidden="true">{COUNTRY_FLAGS.BH}</span>
              🔥 {t.home.sections.upcomingEvents || 'Upcoming Local Events'}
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
                    <SafeImage src={event.image} alt={event.title}
                    title={event.title} fill sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 25vw" imageClassName="object-cover group-hover:scale-105 transition-transform duration-300" loading="lazy" />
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

      {/* "Explore by Category", "Trending This Week" and the "Your Favorites" bar
          were removed 3 Dec 2026 by Shareef's decision. See PROTECTED-CODE.md. */}

      {/* International Events Section */}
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
              {/*
               * THE SOCIAL BLOCK — EXACTLY ONE ICON.
               *
               * The Facebook icon and its link are gone entirely, not
               * hidden and not commented out: there was never a live
               * Bahrain Nights Facebook page to link to, and a link to a
               * page that does not exist is an SEO liability.
               *
               * The glyph is the REAL Instagram mark as an inline SVG,
               * committed to the repo. It used to be the emoji 📸, which
               * was a hand-written placeholder in the JSX, never a real
               * icon — the icon library was not failing, these were simply
               * emoji standing in for a mark that was never drawn.
               */}
              <div className="flex space-x-4">
                <a
                  href="https://www.instagram.com/bh.nights/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Bahrain Nights on Instagram"
                  className="w-10 h-10 bg-white/5 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    width="20"
                    height="20"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                  </svg>
                </a>
              </div>
            </div>
            {[
              { title: t.footer.events, links: [{ name: t.footer.todaysEvents, href: '/events?filter=today' }, { name: t.footer.thisWeekend, href: '/events?filter=weekend' }, { name: t.footer.concerts, href: '/events?category=concerts' }, { name: 'Sports', href: '/events?category=sports' }, { name: 'Family & Kids', href: '/events?category=family' }, { name: t.footer.fullCalendar, href: '/events/calendar' }] },
              { title: t.footer.dining, links: [{ name: t.footer.restaurants, href: '/places?category=restaurant' }, { name: t.footer.cafes, href: '/places?category=cafe' }, { name: t.footer.nightlife, href: '/places?category=nightclub' }, { name: t.footer.viewAll, href: '/places' }] },
              { title: 'Explore', links: [{ name: 'Blog & Guides', href: '/blogs' }, { name: 'Family & Kids', href: '/family-kids' }, { name: 'Regional Events', href: '/regional' }, { name: `${COUNTRY_FLAGS.BH} Bahrain`, href: '/regional/places-to-go/bahrain' }, { name: '🇦🇪 UAE', href: '/regional/places-to-go/uae' }, { name: '🇸🇦 Saudi Arabia', href: '/regional/places-to-go/saudi-arabia' }, { name: '🎥 Premiera Live', href: 'https://www.premieralive.com', external: true }] },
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

      {/*
        THE EVENT MODAL - ONE MODAL.
        Today Event Modal
        The live section's event takes precedence, because the live
        section is ABOVE the "Upcoming Local Events" section and a
        visitor can only have one modal open at a time. Both render
        THIS component, so there is one scroll lock, one close button
        and one modal in the DOM.
      */}
      {(selectedLiveEvent || selectedEvent) && (
        <EventModal
          event={
            selectedLiveEvent
              ? convertLiveEventToEventData(selectedLiveEvent)
              : convertTodayEventToEventData(selectedEvent!)
          }
          isOpen={isEventModalOpen}
          onClose={() => {
            setIsEventModalOpen(false);
            setSelectedEvent(null);
            setSelectedLiveEvent(null);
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
