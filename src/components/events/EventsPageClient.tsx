'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import SurfaceSurpriseMe from '@/components/home/SurfaceSurpriseMe';
import { useSearchParams, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Search, Calendar, MapPin, Clock, Filter, Grid3X3, List, ChevronRight, Star } from 'lucide-react';
import Link from 'next/link';
import AdBanner from '@/components/ads/AdBanner';
import CrossPromoServices from '@/components/CrossPromoServices';
import { sortEventsWithFeatured } from '@/lib/utils/eventSorting';
import { useTranslation } from '@/lib/i18n';
import { todayInBahrain } from '@/lib/utils/date';
import EventModal, { EventData } from '@/components/events/EventModal';
import { eventDateLabel } from '@/components/events/EventCard';
import { cardClickHandler } from '@/lib/crawlable-card';
import { recencyWindowDates } from '@/lib/events/recency-filter';
import { occursOnDate } from '@/lib/events/live-events';
import SafeImage from '@/components/common/SafeImage';
import EventCategoryFallback from '@/components/events/EventCategoryFallback';
import { toSafeJsonLd } from '@/lib/json-ld';

// Event interface
export interface Event {
  id: string;
  title: string;
  slug: string;
  description: string;
  image: string;
  coverUrl?: string; // Full cover image for modal
  category: string;
  categoryColor: string;
  venue: string;
  location: string;
  date: string;
  endDate?: string; // For multi-day events (formatted display string)
  rawDate: string; // ISO date string for filtering
  /**
   * Whether the event RECURS, and the rule that says when.
   *
   * Without these the period chips can only compare date RANGES, and a
   * weekly event's range spans weeks - so it matched every day in it.
   */
  isRecurring?: boolean;
  recurrencePattern?: string | null;
  rawEndDate?: string; // ISO end date for filtering
  /**
   * The event's real end INSTANT. The listing filter is `end_at > now()`.
   */
  endAt?: string;
  /** The event's real start INSTANT. */
  startsAt?: string;
  /**
   * True for a single-night event that runs into the small hours. The card
   * must NOT print a two-day range for it.
   */
  isOvernight?: boolean;
  /**
   * Whether the event RECURS, and the rule that says when.
   *
   * The period chips - Today, This Weekend, This Week, This Month -
   * have to know whether the event happens ON the day being filtered.
   * A weekly event's row spans weeks, so a plain date-range overlap
   * matches every day in that range - and a Friday-night weekly event
   * appeared under "Today" on a Saturday.
   */
  time: string;
  price: string;
  priceNum?: number | null; // Numeric price for modal
  priceCurrency?: string; // Currency code
  isFree: boolean;
  isSoldOut?: boolean; // Event is sold out
  isFeatured?: boolean;
  affiliateUrl?: string; // Booking/ticket URL
}

// Attraction interface for Family & Kids
export interface Attraction {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  area: string;
  priceFrom?: number;
  priceRange?: string;
  rating?: number;
  duration?: string;
  ageRange?: string;
  tags: string[];
  isFeatured: boolean;
}


interface EventsPageClientProps {
  initialEvents: Event[];
  familyAttractions?: Attraction[];
}

export default function EventsPageClient({ initialEvents, familyAttractions = [] }: EventsPageClientProps) {
  const { t } = useTranslation();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(searchParams?.get('category') || 'all');
  /*
   * The selected time filter.
   *
   * `null` means "no narrowing" - the whole upcoming window, which is what
   * the server sends. The old default was 'all', which meant "every event the
   * server sent, finished ones included".
   */
  const [selectedTime, setSelectedTime] = useState<string | null>(
    searchParams?.get('filter') || null
  );
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Modal state
  const [selectedEvent, setSelectedEvent] = useState<EventData | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Convert Event to EventData for modal
  const convertToModalData = useCallback((event: Event): EventData => ({
    id: event.id,
    title: event.title,
    description: event.description || null,
    price: event.priceNum ?? null,
    price_currency: event.priceCurrency || 'BHD',
    image_url: event.image || null,
    cover_url: event.coverUrl || event.image || null,
    venue_name: event.venue || null,
    location: event.location || null,
    category: event.category || null,
    start_date: event.rawDate || null,
    start_time: event.time || null,
    end_date: event.rawEndDate || null,
    affiliate_url: event.affiliateUrl || '',
  }), []);

  // Handle event card click
  // The card is a real <a href>, so the default navigation is cancelled ONLY
  // for a plain click (which opens the modal). A modified click — ctrl/cmd/
  // shift click, middle click — is left alone so the browser follows the
  // link and opens the event page in a new tab, exactly as a link should.
  const handleEventClick = useCallback((event: Event, e: React.MouseEvent) => {
    cardClickHandler(e, () => {
      setSelectedEvent(convertToModalData(event));
      setIsModalOpen(true);
    });
  }, [convertToModalData]);

  // Close modal
  const handleCloseModal = useCallback(() => {
    setIsModalOpen(false);
    setSelectedEvent(null);
  }, []);

  // Translated categories
  const categories = [
    { id: 'all', name: t.events.categories.all, icon: '🎭' },
    { id: 'music', name: t.events.categories.music, icon: '🎵' },
    { id: 'dining', name: t.events.categories.dining, icon: '🍽️' },
    { id: 'family', name: t.events.categories.family, icon: '👨‍👩‍👧‍👦' },
    { id: 'arts', name: t.events.categories.arts, icon: '🎨' },
    { id: 'sports', name: t.events.categories.sports, icon: '⚽' },
    { id: 'nightlife', name: t.events.categories.nightlife, icon: '🌙' },
    { id: 'business', name: t.events.categories.business, icon: '💼' },
    { id: 'wellness', name: t.events.categories.wellness, icon: '🧘' },
    { id: 'shopping', name: t.events.categories.shopping, icon: '🛍️' },
    { id: 'community', name: t.events.categories.community, icon: '🤝' },
  ];

  /*
   * The time filters.
   *
   * There is NO "All Dates" chip. "All Dates" meant "everything the server
   * sent, including events that had already happened", which is why the page
   * opened with a grid of dead events and a count of 39.
   *
   * The list itself is now ALWAYS the upcoming window - the server only
   * sends events that have not finished - so the default view needs no chip
   * to say so. The remaining chips narrow that window.
   */
  const timeFilters = [
    { id: 'today', name: t.events.filters.today },
    { id: 'weekend', name: t.events.filters.thisWeekend },
    { id: 'week', name: t.events.filters.thisWeek },
    { id: 'month', name: t.events.filters.thisMonth },
  ];

  // Use initialEvents directly - SSR ensures data is already available
  const events = initialEvents || [];

  // Update URL when filters change (without page reload)
  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedCategory !== 'all') params.set('category', selectedCategory);
    if (selectedTime) params.set('filter', selectedTime);

    const newUrl = params.toString() ? `/events?${params.toString()}` : '/events';
    router.replace(newUrl, { scroll: false });
  }, [selectedCategory, selectedTime, router]);

  // Map filter category IDs to database category values
  // Filter ID -> array of matching database categories
  const categoryFilterMapping: Record<string, string[]> = {
    'music': ['concerts', 'music', 'comedy'],  // Music & Concerts includes concerts and comedy
    'dining': ['dining', 'food', 'restaurant', 'brunch'],
    'family': ['family', 'kids', 'children'],
    'arts': ['cultural', 'arts', 'theatre', 'theater', 'art'],
    'sports': ['sports', 'fitness', 'sport'],
    'nightlife': ['nightlife', 'club', 'party'],
    'business': ['business', 'networking', 'conference'],
    'wellness': ['wellness', 'spa', 'yoga', 'health'],
    'shopping': ['shopping', 'market', 'retail'],
    'community': ['community', 'charity', 'volunteer'],
  };

  // Filter events based on search, category, and time
  const filteredEvents = useMemo(() => {
    const filtered = events.filter((event) => {
      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesSearch =
          event.title.toLowerCase().includes(query) ||
          event.venue.toLowerCase().includes(query) ||
          event.description?.toLowerCase().includes(query);
        if (!matchesSearch) return false;
      }

      // Category filter - use mapping to match database categories
      if (selectedCategory !== 'all') {
        const eventCategory = event.category.toLowerCase();
        const allowedCategories = categoryFilterMapping[selectedCategory.toLowerCase()];

        if (allowedCategories) {
          // Check if event category matches any in the allowed list
          if (!allowedCategories.includes(eventCategory)) {
            return false;
          }
        } else {
          // Fallback to direct comparison if no mapping exists
          if (eventCategory !== selectedCategory.toLowerCase()) {
            return false;
          }
        }
      }

      /*
       * The time filter - use ISO string comparison to avoid timezone issues.
       *
       * Every chip operates WITHIN the upcoming window. The window itself
       * is applied in the DATABASE (see src/app/events/page.tsx), so there is
       * no 'all' case here any more: the rows arriving in the browser are
       * already the events that have not finished.
       *
       * For ongoing/multi-day events, the check is whether the event is
       * ACTIVE during the filter period.
       */
      if (selectedTime) {
        /*
         * THE PERIOD FILTERS, ON TIMESTAMPS.
         *
         * "Today" must mean "ENDS AFTER NOW AND STARTS BEFORE TOMORROW
         * 00:00 Bahrain". A naive date match - "the event's date is today" -
         * brings Friday's overnight party back under the chip on Saturday
         * morning, because its `end_date` is Saturday. That is exactly the
         * bug the timestamp filter fixed on the listing.
         *
         * The event's real instants come from `end_at` / `starts_at`, which
         * are computed on the SERVER. The comparison below uses them
         * directly, so a visitor in another time zone sees the same list -
         * the "now" is the browser's clock, but the event instants and the
         * period boundaries are absolute.
         */
        const nowMs = Date.now();
        const todayISO = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bahrain' });

        // The event's real start and end INSTANTS.
        const eventEndMs = event.endAt ? Date.parse(event.endAt) : null;
        const eventStartMs = event.startsAt ? Date.parse(event.startsAt) : null;

        // Event start and end dates (for multi-day events)
        const eventStartISO = event.rawDate;
        const eventEndISO = event.rawEndDate || eventStartISO; // Use start date if no end date
        if (!eventStartISO) return true; // Skip if no date

        // Helper to add days to ISO date string
        const addDays = (isoDate: string, days: number): string => {
          const date = new Date(isoDate + 'T12:00:00Z'); // Use noon UTC to avoid DST issues
          date.setUTCDate(date.getUTCDate() + days);
          return date.toISOString().split('T')[0];
        };

        /*
         * DOES THE EVENT HAPPEN ON THAT DAY?
         *
         * THE FIX. The old check was a plain date-RANGE overlap:
         *
         *     eventStartISO <= periodEndISO && eventEndISO >= periodStartISO
         *
         * A weekly event's ROW spans weeks, so the overlap matched every
         * day in that range - which is how a Friday brunch, a Wednesday
         * jazz night and a Thursday drunch all appeared under "Today" on
         * a Saturday.
         *
         * So a RECURRING event is checked against its RULE: it must fire
         * on the day being filtered. And the rule logic is NOT written
         * again here - it is the shared `occursOnDate()`, built on the
         * same `occurrencesOn()` the homepage uses. The homepage is the
         * proof that it is right: it never showed a Friday event on a
         * Thursday.
         *
         * A NON-recurring event keeps the range overlap, which is
         * correct for a genuine multi-day event.
         */
        const isEventActiveDuring = (periodStartISO: string, periodEndISO: string): boolean => {
          if (event.isRecurring || event.recurrencePattern) {
            for (
              let theDate = periodStartISO;
              theDate <= periodEndISO;
              theDate = addDays(theDate, 1)
            ) {
              if (
                occursOnDate(
                  {
                    date: eventStartISO,
                    start_date: eventStartISO,
                    end_date: eventEndISO,
                    is_recurring: event.isRecurring,
                    recurrence_pattern: event.recurrencePattern,
                  },
                  theDate
                )
              ) {
                return true;
              }
            }
            return false;
          }
          return eventStartISO <= periodEndISO && eventEndISO >= periodStartISO;
        };

        // Get day of week (0=Sun, 1=Mon, ..., 6=Sat)
        const todayDate = new Date(todayISO + 'T12:00:00Z');
        const dayOfWeek = todayDate.getUTCDay();

        /*
         * EVERY PERIOD FILTER EXCLUDES AN EVENT THAT HAS ALREADY ENDED.
         *
         * The listing already filters these in the database, but the
         * chips run over the same set on the client, and the set can be
         * stale by the time the visitor clicks. An event that ended at
         * 03:00 must not appear under "This Weekend" at 09:00.
         */
        if (eventEndMs !== null && eventEndMs <= nowMs) return false;

        switch (selectedTime) {
          case 'today': {
            /*
             * TODAY.
             *
             * Three conditions, and ALL of them must hold:
             *
             *   1. it has not already ended
             *   2. it starts before tomorrow 00:00 Bahrain
             *   3. IT ACTUALLY HAPPENS TODAY
             *
             * The third one is the fix. The old code only reached the
             * date-overlap check when the row had NO timestamps at
             * all - and a row that HAS timestamps never consulted its
             * recurrence. So a weekly event whose row spans weeks was
             * decided purely by its start and end instants, and a
             * Friday brunch appeared under "Today" on a Saturday.
             *
             * The occurrence check now runs for every row, and it is
             * the shared one - the same logic the homepage uses.
             */
            if (eventEndMs !== null && eventEndMs <= nowMs) return false;
            const tomorrowStart = Date.parse(
              addDays(todayISO, 1) + 'T00:00:00+03:00'
            );
            if (eventStartMs !== null && eventStartMs >= tomorrowStart) return false;

            /*
             * DOES IT HAPPEN TODAY?
             *
             * For a RECURRING event this is the rule: it must fire
             * today. For a plain event it is the date overlap, which
             * is correct for a genuine multi-day event.
             */
            if (!isEventActiveDuring(todayISO, todayISO)) return false;
            break;
          }

          case 'weekend': {
            /*
             * THE SHARED WEEKEND WINDOW.
             *
             * The Bahrain weekend is Thursday to Saturday. The server
             * used Saturday to Sunday and the client used Thursday to
             * Saturday, so the same chip selected different days on
             * each side. The rule now lives in ONE place -
             * recencyWindowDates in src/lib/events/recency-filter.ts -
             * and both sides use it.
             */
            const weekendDates = recencyWindowDates('weekend', new Date());
            if (
              !isEventActiveDuring(
                weekendDates[0],
                weekendDates[weekendDates.length - 1]
              )
            ) {
              return false;
            }
            break;
          }

          case 'week': {
            /*
             * THE SHARED WEEK WINDOW.
             *
             * The client used Monday-to-Sunday of the CURRENT week and
             * the server used the NEXT SEVEN DAYS. On a Monday they are
             * the same; on a Sunday they are not. The rule now lives in
             * ONE place, and both sides use it.
             */
            const weekDates = recencyWindowDates('week', new Date());
            if (
              !isEventActiveDuring(weekDates[0], weekDates[weekDates.length - 1])
            ) {
              return false;
            }
            break;
          }

          case 'month': {
            /*
             * THE MONTH WINDOW IS THE NEXT 30 DAYS.
             *
             * It used to be THE CURRENT CALENDAR MONTH - the first of
             * the month to the last of the month. That is a different
             * rule from the one the server applies, and the two disagreed
             * on twelve rows.
             *
             * The difference is worst at the end of a month: on 31
             * December the calendar month is ONE day long, while the
             * server's month window looks thirty days ahead. So the same
             * chip meant two different things, and the count in the
             * header disagreed with the grid.
             *
             * The shared resolver in src/lib/events/recency-filter.ts is
             * the single rule. The server already uses it.
             */
            const monthDates = recencyWindowDates('month', new Date());
            if (!isEventActiveDuring(monthDates[0], monthDates[monthDates.length - 1])) {
              return false;
            }
            break;
          }
        }
      }

      return true;
    });

    // Always sort with featured events first (alphabetically), then non-featured by date
    /*
     * The sort key MUST be the same on the server and in the browser, or
     * React re-orders the grid after hydration and the cards visibly jump.
     *
     * `todayInBahrain()` is used on BOTH sides for exactly that reason. The
     * server renders the date in its own markup, and the client recomputes
     * it - if the two ever disagreed (a UTC date on one side, a Bahrain
     * date on the other) the order would differ and the grid would jump.
     */
    return sortEventsWithFeatured(filtered, todayInBahrain());
  }, [events, searchQuery, selectedCategory, selectedTime]);

  const handleClearFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedTime(null);
  };

  // Generate JSON-LD for events (limited to first 10 for performance)
  const eventsJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: filteredEvents.slice(0, 10).map((event, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': 'Event',
        name: event.title,
        description: event.description,
        /*
         * The REAL INSTANTS, not the calendar dates.
         *
         * `startDate` / `endDate` in the structured data must be ISO 8601
         * timestamps. For an overnight event the calendar `end_date` is the
         * next day only because the party crosses midnight, so publishing
         * it puts a WRONG end date into Google's results - it would say
         * the event runs until the following evening.
         *
         * `end_at` is the real end instant, and it is what the listing
         * filters on, so it is the same answer everywhere.
         */
        startDate: event.startsAt || event.rawDate,
        endDate: event.endAt || event.rawEndDate || event.rawDate,
        location: {
          '@type': 'Place',
          name: event.venue,
          address: {
            '@type': 'PostalAddress',
            addressLocality: 'Bahrain'
          }
        },
        image: event.image,
        url: `https://www.bahrainnights.com/events/${event.slug}`,
        offers: event.isFree ? {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'BHD',
          availability: 'https://schema.org/InStock'
        } : undefined,
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode'
      }
    }))
  };

  return (
    <>
      {/* JSON-LD Structured Data for Events */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toSafeJsonLd(eventsJsonLd) }}
      />

      <main className="min-h-screen bg-slate-950">
      {/* Hero Section */}
      <section className="relative pt-24 pb-12 overflow-hidden">
        <div className="absolute inset-0">
          <div className="absolute inset-0 bg-gradient-to-b from-purple-500/10 via-pink-500/5 to-transparent" />
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center mb-8"
          >
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-white mb-4">
              {t.events.hero.title}{' '}
              <span className="bg-gradient-to-r from-purple-400 via-pink-400 to-orange-400 bg-clip-text text-transparent">
                {t.events.hero.titleHighlight}
              </span>
            </h1>
            <p className="text-gray-400 text-lg md:text-xl max-w-2xl mx-auto">
              {t.events.hero.subtitle}
            </p>
          </motion.div>

          {/* Search Bar */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="max-w-2xl mx-auto mb-8"
          >
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.events.search.placeholder}
                className="w-full pl-12 pr-4 py-4 bg-white/10 border border-white/10 rounded-2xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50 transition-all"
              />
            </div>
          </motion.div>

          {/* Time Filters */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="flex flex-wrap justify-center gap-2 mb-6"
          >
            {timeFilters.map((filter) => (
              <button
                key={filter.id}
                onClick={() => setSelectedTime(filter.id)}
                className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${
                  selectedTime === filter.id
                    ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white'
                    : 'bg-white/5 text-gray-300 hover:bg-white/10 border border-white/10'
                }`}
              >
                {filter.name}
              </button>
            ))}
          </motion.div>
        </div>
      </section>

      {/* Mobile Category Filter - Horizontal Scrollable Pills */}
      <section className="lg:hidden px-4 pb-4 -mt-4">
        <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
          {categories.map((category) => (
            <button
              key={category.id}
              onClick={() => setSelectedCategory(category.id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-full whitespace-nowrap text-sm transition-all ${
                selectedCategory === category.id
                  ? 'bg-purple-600 text-white'
                  : 'bg-white/10 text-gray-300 hover:bg-white/15'
              }`}
            >
              <span>{category.icon}</span>
              <span>{category.id === 'all' ? t.events.categories.allShort : category.name.split(' ')[0]}</span>
            </button>
          ))}
        </div>

        {/* Mobile Quick Links */}
        <div className="flex gap-3 mt-3">
          <Link
            href="/events/calendar"
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 bg-white/5 border border-white/10 rounded-xl text-yellow-400 text-sm font-medium"
          >
            <Calendar className="w-4 h-4" />
            {t.events.calendar}
          </Link>
          <Link
            href="/list-event"
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-500 rounded-xl text-white text-sm font-medium"
          >
            {t.nav.listEvent}
          </Link>
        </div>
      </section>

      {/* Ad Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-8">
        <AdBanner targetPage="events" placement="banner" limit={5} />
      </section>

      {/* Main Content */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <div className="flex flex-col lg:flex-row gap-8">
          {/* Sidebar Filters - Hidden on Mobile */}
          <div className="hidden lg:block lg:w-64 flex-shrink-0">
            <div className="sticky top-24 bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl p-4">
              <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                <Filter className="w-5 h-5" />
                {t.events.sidebar.categories}
              </h2>
              <div className="space-y-2">
                {categories.map((category) => (
                  <button
                    key={category.id}
                    onClick={() => setSelectedCategory(category.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left transition-all ${
                      selectedCategory === category.id
                        ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                        : 'text-gray-300 hover:bg-white/5'
                    }`}
                  >
                    <span className="text-xl">{category.icon}</span>
                    <span className="text-sm">{category.name}</span>
                  </button>
                ))}
              </div>

              {/* Calendar Link */}
              <div className="mt-6 pt-6 border-t border-white/10">
                <Link
                  href="/events/calendar"
                  className="flex items-center gap-2 text-yellow-400 hover:text-yellow-300 transition-colors"
                >
                  <Calendar className="w-5 h-5" />
                  <span className="font-medium">{t.events.sidebar.viewFullCalendar}</span>
                  <ChevronRight className="w-4 h-4" />
                </Link>
              </div>

              {/* List Your Event CTA */}
              <div className="mt-4 pt-4 border-t border-white/10">
                <Link
                  href="/list-event"
                  className="block w-full text-center px-4 py-3 bg-gradient-to-r from-cyan-500 to-blue-500 text-white font-semibold rounded-xl hover:shadow-lg hover:shadow-cyan-500/25 transition-all"
                >
                  {t.events.sidebar.listYourEvent}
                </Link>
              </div>

              {/* Sidebar Ad */}
              <div className="mt-6">
                <AdBanner targetPage="events" placement="sidebar" />
              </div>
            </div>
          </div>

          {/* Events Grid */}
          <div className="flex-1">
            {/* Header */}
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-4">
                <p className="text-gray-400">
                  {selectedCategory === 'family'
                    ? `${filteredEvents.length} ${t.events.results.eventsPlus} ${familyAttractions.length} ${t.events.results.activitiesFound}`
                    : `${filteredEvents.length} ${t.events.results.eventsFound}`
                  }
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-2 rounded-lg transition-colors ${
                    viewMode === 'grid' ? 'bg-white/10 text-white' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Grid3X3 className="w-5 h-5" />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-2 rounded-lg transition-colors ${
                    viewMode === 'list' ? 'bg-white/10 text-white' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <List className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Family & Kids Attractions Section */}
            {selectedCategory === 'family' && familyAttractions.length > 0 && (
              <div className="mb-8">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-2xl">👨‍👩‍👧‍👦</span>
                    {t.events.familySection.title}
                  </h2>
                  <Link
                    href="/explore/kids"
                    className="text-green-400 hover:text-green-300 text-sm font-medium transition-colors"
                  >
                    {t.events.familySection.viewAll}
                  </Link>
                </div>
                <motion.div
                  className="grid gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-3"
                  initial="hidden"
                  animate="visible"
                  variants={{
                    visible: { transition: { staggerChildren: 0.05 } }
                  }}
                >
                  {familyAttractions.map((attraction) => (
                    <motion.div
                      key={attraction.id}
                      variants={{
                        hidden: { opacity: 0, y: 20 },
                        visible: { opacity: 1, y: 0 }
                      }}
                      whileHover={{ y: -6 }}
                      className="group"
                    >
                      <Link href={`/attractions/${attraction.slug}`} className="block">
                        <div className="relative bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl overflow-hidden hover:border-green-400/50 transition-all duration-300">
                          <div className="relative aspect-video overflow-hidden">
                            <SafeImage
                              src={attraction.image}
                              alt={attraction.name}
                              title={attraction.name}
                              fill
                              imageClassName="object-cover object-top group-hover:scale-105 transition-transform duration-300"
                              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                            <div className="absolute top-3 left-3 px-3 py-1 bg-green-500 text-white text-xs font-bold rounded-full">
                              {t.events.familySection.activity}
                            </div>
                            {attraction.rating && (
                              <div className="absolute top-3 right-3 px-2 py-1 bg-black/70 text-white text-xs rounded-full flex items-center gap-1">
                                ⭐ {attraction.rating.toFixed(1)}
                              </div>
                            )}
                            {attraction.isFeatured && (
                              <div className="absolute bottom-3 left-3 px-2 py-1 bg-yellow-500 text-black text-xs font-bold rounded-full">
                                ⭐ {t.common.featured}
                              </div>
                            )}
                          </div>
                          <div className="p-4">
                            <h3 className="text-lg font-bold text-white group-hover:text-green-400 transition-colors line-clamp-2 mb-2">
                              {attraction.name}
                            </h3>
                            <div className="space-y-2 text-sm text-gray-400">
                              <div className="flex items-center gap-2">
                                <MapPin className="w-4 h-4 text-green-400" />
                                <span className="line-clamp-1">{attraction.area}</span>
                              </div>
                              {attraction.duration && (
                                <div className="flex items-center gap-2">
                                  <Clock className="w-4 h-4 text-green-400" />
                                  <span>{attraction.duration}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </Link>
                    </motion.div>
                  ))}
                </motion.div>
              </div>
            )}

            {/* Events Section Header when in Family category */}
            {selectedCategory === 'family' && filteredEvents.length > 0 && (
              <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
                <span className="text-2xl">🎭</span>
                {t.events.familySection.familyEvents}
              </h2>
            )}

            {filteredEvents.length > 0 ? (
              <motion.div
                className={`grid gap-6 ${
                  viewMode === 'grid'
                    ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
                    : 'grid-cols-1'
                }`}
                initial="hidden"
                animate="visible"
                variants={{
                  visible: { transition: { staggerChildren: 0.05 } }
                }}
              >
                {filteredEvents.map((event) => (
                  <motion.a
                    key={event.id}
                    href={`/events/${event.slug}`}
                    data-testid="event-card"
                    variants={{
                      hidden: { opacity: 0, y: 20 },
                      visible: { opacity: 1, y: 0 }
                    }}
                    whileHover={{ y: -6 }}
                    className="group cursor-pointer block"
                    onClick={(e) => handleEventClick(event, e)}
                  >
                    <div className={`relative bg-white/5 backdrop-blur-sm border ${event.isFeatured ? 'border-yellow-400/50 ring-1 ring-yellow-400/20' : 'border-white/10'} rounded-2xl overflow-hidden hover:border-yellow-400/50 transition-all duration-300`}>
                      <div className="relative aspect-video overflow-hidden">
                        <SafeImage
                          src={event.image}
                          alt={event.title}
                          title={event.title}
                          fill
                          imageClassName="object-cover object-top group-hover:scale-105 transition-transform duration-300"
                          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                          placeholder={
                            <EventCategoryFallback
                              category={event.category}
                              title={event.title}
                            />
                          }
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                        <div className={`absolute top-3 left-3 px-3 py-1 ${event.categoryColor} text-white text-xs font-bold rounded-full capitalize`}>
                          {event.category}
                        </div>
                        {/* Featured Badge - prominent at top right */}
                        {event.isFeatured && (
                          <div className="absolute top-3 right-3 px-3 py-1 bg-yellow-400 text-black text-xs font-bold rounded-full flex items-center gap-1 shadow-lg z-10">
                            <Star className="w-3 h-3 fill-current" />
                            {t.common.featured}
                          </div>
                        )}
                        {/* Date Badge - moved below featured if present */}
                        <div className={`absolute ${event.isFeatured ? 'top-10' : 'top-3'} right-3 px-3 py-1 bg-black/70 text-white text-xs rounded-full`}>
                          {(() => {
                            const l = eventDateLabel(event);
                            return l.time ? `${l.date} \u00b7 ${l.time}` : l.date;
                          })()}
                        </div>
                      </div>
                      <div className="p-4">
                        <h3 className="text-lg font-bold text-white group-hover:text-yellow-400 transition-colors line-clamp-2 mb-2">
                          {event.title}
                        </h3>
                        <div className="space-y-2 text-sm text-gray-400">
                          <div className="flex items-center gap-2">
                            <MapPin className="w-4 h-4 text-yellow-400" />
                            <span className="line-clamp-1">{event.venue}</span>
                          </div>
                          {/* Only show time if it's set and not TBA */}
                          {event.time && !event.time.toLowerCase().includes('tba') && (
                            <div className="flex items-center gap-2">
                              <Clock className="w-4 h-4 text-yellow-400" />
                              <span>{event.time}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </motion.a>
                ))}
              </motion.div>
            ) : selectedCategory === 'family' && familyAttractions.length > 0 ? (
              /* No events but we have attractions - show "no events" message only */
              <div className="text-center py-8 border-t border-white/10 mt-4">
                <p className="text-gray-400">
                  {t.events.familySection.noEventsMessage}
                </p>
              </div>
            ) : (
              /* Empty State */
              <div className="text-center py-16">
                <div className="text-6xl mb-4">🎭</div>
                <h3 className="text-2xl font-bold text-white mb-2">
                  {/*
                    A time filter that matches nothing is an EMPTY PERIOD,
                    not an empty site. Say so, and give a way back to the
                    full upcoming list.
                  */}
                  {selectedTime && !searchQuery && selectedCategory === 'all'
                    ? t.events.emptyState.noEventsInPeriod
                    : t.events.emptyState.title}
                </h3>
                <p className="text-gray-400 mb-6">
                  {selectedTime && !searchQuery && selectedCategory === 'all'
                    ? t.events.emptyState.seeAllUpcoming
                    : searchQuery || selectedCategory !== 'all'
                      ? t.events.emptyState.tryAdjusting
                      : t.events.emptyState.checkBackSoon}
                </p>
                {(searchQuery || selectedCategory !== 'all' || selectedTime) && (
                  <button
                    onClick={handleClearFilters}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-purple-500 to-pink-500 text-white font-semibold rounded-xl hover:shadow-lg transition-all"
                  >
                    {t.events.emptyState.clearFilters}
                  </button>
                )}
                <div className="mt-8">
                  <p className="text-gray-500 mb-4">{t.events.emptyState.haveEvent}</p>
                  <Link
                    href="/list-event"
                    className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-cyan-500 to-blue-500 text-white font-semibold rounded-xl hover:shadow-lg transition-all"
                  >
                    {t.events.sidebar.listYourEvent}
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Event Production Services */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <CrossPromoServices context="event" />
      </div>
      {/*
       * SURPRISE ME — scoped to THIS surface's filtered set.
       *
       * `filteredEvents` already carries every filter the visitor has
       * applied (search, category, date period), so the picker respects
       * them: it never offers an event the page is not showing.
       */
      }
      <SurfaceSurpriseMe
        kind="events"
        country={searchParams?.get('country') || null}
        options={filteredEvents.map((event) => ({
          type: 'event' as const,
          id: event.id,
          title: event.title,
          slug: event.slug,
          image: event.image || '',
          venue: event.venue,
          category: event.category || 'Event',
          time: event.time,
          href: `/events/${event.slug}`,
          country: 'Bahrain',
        }))}
      />
    </main>

      {/* Event Modal */}
      <EventModal
        event={selectedEvent}
        isOpen={isModalOpen}
        onClose={handleCloseModal}
      />
    </>
  );
}
