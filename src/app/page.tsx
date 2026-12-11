import { supabaseAdmin } from '@/lib/supabase';
import { getLiveEventCounts } from '@/lib/events/counts';
import HomePageClient, { HomepageMovie, TodayEvent } from '@/components/home/HomePageClient';
import { getInternationalCountrySummaries } from '@/lib/international-events';
import { getBookingUrlsByMovie } from '@/lib/cinema/booking-urls';
import {
  liveEventsAt,
  startingSoon,
  type LiveEvent,
  type LiveEventRow,
} from '@/lib/events/live-events';

// ISR: Regenerate page every 2 minutes for fresh data without hitting DB on every request
// This is the KEY performance optimization - cached HTML served instantly
export const revalidate = 120;

/**
 * THE LIVE EVENTS, FOR THE HOMEPAGE'S "HAPPENING NOW" SECTION.
 *
 * The section was removed on 3 December 2026 (commit 7ddc5771) and
 * restored on 10 December 2026.
 *
 * The rule lives in src/lib/events/live-events.ts, and it is stated
 * there once and tested once. This function only FETCHES and hands the
 * rows over.
 *
 * WHY THE ROWS ARE FETCHED HERE AND NOT IN THE API
 * ----------------------------------------------
 *
 * The section must be in the FIRST PAINT - it must never flash in late
 * - so the data has to be on the server when the page renders. That
 * means one query here, not a client fetch.
 *
 * THE COUNTRY FILTER
 * ------------------
 *
 * `country = 'Bahrain' OR country IS NULL`, which is the shared rule
 * in src/lib/places-country.ts: a row with no country IS Bahrain, and
 * a row is never excluded for lacking a tag. A plain
 * `.eq('country', 'Bahrain')` would drop every row whose country is
 * NULL, which is exactly how Nebo's Lounge once vanished from /places.
 */
async function getLiveEvents(): Promise<{
  live: LiveEvent[];
  soon: LiveEvent[];
}> {
  const SELECT = [
    'id', 'title', 'slug', 'venue_name', 'cover_url', 'category',
    'date', 'start_date', 'end_date', 'time', 'start_time', 'end_time',
    'starts_at', 'end_at', 'country', 'status', 'is_hidden',
    'is_recurring', 'recurrence_pattern',
    /* the modal needs the source's own text and its ticket links */
    'description', 'affiliate_url', 'booking_url', 'source_url',
  ].join(',');

  const { data, error } = await supabaseAdmin
    .from('events')
    .select(SELECT)
    .eq('status', 'published')
    .eq('is_hidden', false)
    .or('country.eq.Bahrain,country.is.null')
    .limit(2000);

  if (error) {
    console.error('Error fetching live events:', error);
    return { live: [], soon: [] };
  }

  const rows = (data || []) as unknown as LiveEventRow[];
  const now = new Date();
  return {
    live: liveEventsAt(rows, now),
    soon: startingSoon(rows, now, 6),
  };
}

// Category mapping for display
const categoryDisplay: Record<string, { label: string; icon: string }> = {
  music: { label: 'Live Music', icon: '🎵' },
  sports: { label: 'Sports', icon: '⚽' },
  arts: { label: 'Arts & Culture', icon: '🎨' },
  dining: { label: 'Dining', icon: '🍽️' },
  community: { label: 'Community', icon: '🤝' },
  shopping: { label: 'Shopping', icon: '🛍️' },
  special: { label: 'Special Event', icon: '⭐' },
  nightlife: { label: 'Nightlife', icon: '🌙' },
  family: { label: 'Family', icon: '👨‍👩‍👧‍👦' },
};

// Fetch upcoming events - show next 4 events regardless of date
async function getTodayEvents(): Promise<TodayEvent[]> {
  const today = new Date().toISOString().split('T')[0];

  // Fetch upcoming events (today and future) - not just today
  const { data: upcomingEvents, error } = await supabaseAdmin
    .from('events')
    .select('id, title, slug, venue_name, time, cover_url, category, date, is_featured, view_count, affiliate_url, booking_url, source_url')
    .eq('status', 'published')
    .eq('is_hidden', false)
    .eq('country', 'Bahrain')
    .gte('date', today)
    .order('date', { ascending: true })
    .order('is_featured', { ascending: false })
    .order('view_count', { ascending: false })
    .limit(20);

  if (error || !upcomingEvents) {
    console.error('Error fetching upcoming events:', error);
    return [];
  }

  // Group by category and take the best event from each for diversity
  const categoryOrder = ['music', 'sports', 'arts', 'dining', 'community', 'shopping', 'nightlife', 'special', 'family'];
  const seenCategories = new Set<string>();
  const events: TodayEvent[] = [];

  // First pass: get one event per category (from soonest events)
  for (const category of categoryOrder) {
    if (events.length >= 8) break;
    const event = upcomingEvents.find(e => e.category === category && !seenCategories.has(e.category));
    if (event) {
      seenCategories.add(event.category);
      const catInfo = categoryDisplay[event.category] || { label: event.category, icon: '📅' };
      events.push({
        id: event.id,
        title: event.title,
        slug: event.slug,
        venue: event.venue_name || 'TBA',
        time: event.time || 'Check listing',
        image: event.cover_url || 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=400&h=500&fit=crop',
        category: catInfo.label,
        date: event.date,
        affiliate_url: event.affiliate_url,
        booking_url: event.booking_url,
        source_url: event.source_url,
      });
    }
  }

  // Second pass: fill remaining slots with soonest events
  if (events.length < 8) {
    const existingIds = new Set(events.map(e => e.id));
    for (const event of upcomingEvents) {
      if (events.length >= 8) break;
      if (!existingIds.has(event.id)) {
        const catInfo = categoryDisplay[event.category] || { label: event.category, icon: '📅' };
        events.push({
          id: event.id,
          title: event.title,
          slug: event.slug,
          venue: event.venue_name || 'TBA',
          time: event.time || 'Check listing',
          image: event.cover_url || 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=400&h=500&fit=crop',
          category: catInfo.label,
          date: event.date,
          affiliate_url: event.affiliate_url,
          booking_url: event.booking_url,
          source_url: event.source_url,
        });
      }
    }
  }

  return events;
}

// Fetch now showing movies (VOX, manual entries, or any source with valid poster)
async function getMovies(): Promise<HomepageMovie[]> {
  // Indian language codes to exclude: hi=Hindi, ml=Malayalam, ta=Tamil, te=Telugu, kn=Kannada
  const indianLanguages = ['hi', 'ml', 'ta', 'te', 'kn'];

  const { data, error } = await supabaseAdmin
    .from('movies')
    .select('id, title, slug, poster_url, backdrop_url, tmdb_rating, genre, duration_minutes, language, release_date, is_now_showing, synopsis, trailer_url, trailer_key, movie_cast, scraped_from')
    .eq('is_now_showing', true)
    .not('language', 'in', `(${indianLanguages.join(',')})`)
    // Show movies from any source (VOX, manual, etc) or null (legacy)
    .or('scraped_from.is.null,scraped_from.cs.{vox}')
    // Must have a valid poster URL (starts with http)
    .like('poster_url', 'http%')
    .order('tmdb_rating', { ascending: false })
    .limit(16); // Fetch more to filter duplicates and placeholder posters

  if (error) {
    console.error('Error fetching movies:', error);
    return [];
  }

  // Filter out movies with placeholder images and duplicates
  const validMovies = (data || []).filter((movie: HomepageMovie) => {
    const poster = movie.poster_url || '';
    // Exclude placeholder images
    if (poster.includes('placeholder') || poster.includes('null') || !poster.startsWith('http')) {
      return false;
    }
    return true;
  });

  // Remove duplicates by title (case-insensitive)
  const seen = new Set<string>();
  const uniqueMovies = validMovies.filter((movie: HomepageMovie) => {
    const key = movie.title.toLowerCase().trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Homepage payload cap (Phase 4): at most 8 cinema cards on first paint.
  // The section header links to /cinema for the rest.
  return uniqueMovies.slice(0, 8);
}

// Fetch live event counts matching /events and /international sources
// Fetch stats for the homepage
// Fetch surprise me data (random events, places, attractions)
async function getSurpriseData() {
  const today = new Date().toISOString().split('T')[0];
  
  const [eventsResult, venuesResult, attractionsResult] = await Promise.all([
    // Random upcoming events
    supabaseAdmin
      .from('events')
      .select('id, title, slug, venue_name, cover_url, category, time, country')
      .eq('status', 'published')
      .eq('is_hidden', false)
      .eq('country', 'Bahrain')
      .gt('end_at', new Date().toISOString())
      .limit(50),
    /*
     * RANDOM VENUES / PLACES.
     *
     * Only APPROVED, VISIBLE venues — the same rows /api/public/venues
     * returns. Before this, the picker could offer a venue that the Places
     * page does not list at all.
     */
    supabaseAdmin
      .from('venues')
      .select('id, name, slug, cover_url, category')
      .eq('status', 'approved')
      .or('is_hidden.is.null,is_hidden.eq.false')
      .limit(50),
    /*
     * RANDOM ATTRACTIONS — ACTIVE ONLY.
     *
     * The attraction detail page looks the row up with
     * `.eq('slug', slug).eq('is_active', true)`, so an inactive attraction
     * links to a 404. 79 of the 116 attraction rows are inactive.
     */
    supabaseAdmin
      .from('attractions')
      .select('id, name, slug, featured_image, category')
      .eq('is_active', true)
      .limit(50),
  ]);

  const events = (eventsResult.data || []).map(e => ({
    type: 'event' as const,
    id: e.id,
    title: e.title,
    slug: e.slug,
    image: e.cover_url || '/images/event-placeholder.svg',
    venue: e.venue_name,
    category: e.category || 'Event',
    time: e.time,
    href: `/events/${e.slug}`,
    country: e.country || 'Bahrain',
  }));

  const places = (venuesResult.data || []).map(v => ({
    type: 'place' as const,
    id: v.id,
    title: v.name,
    slug: v.slug,
    image: v.cover_url || '/placeholder-venue.svg',
    category: v.category || 'Venue',
    // NOT /venues/<slug>: there is no [slug] route under /venues, so EVERY
    // place "surprise" was a 404. The Places detail route is /places/<slug>.
    href: `/places/${v.slug}`,
    country: 'Bahrain',
  }));

  const attractions = (attractionsResult.data || []).map(a => ({
    type: 'attraction' as const,
    id: a.id,
    title: a.name,
    slug: a.slug,
    image: a.featured_image || '/images/attraction-placeholder.svg',
    category: a.category || 'Attraction',
    href: `/attractions/${a.slug}`,
    country: 'Bahrain',
  }));

  return { events, places, attractions };
}

// Server Component - data is fetched BEFORE the page renders
export default async function BahrainNightsHomepage() {
  // Fetch all data on the server - NO loading state needed!
  const [movies, todayEvents, surpriseData, liveEventCounts, internationalCountries, liveEvents] = await Promise.all([
    getMovies(),
    getTodayEvents(),
    getSurpriseData(),
    getLiveEventCounts(),
    getInternationalCountrySummaries(),
    getLiveEvents(),
  ]);

  // The per-film booking URLs are read in a separate, fault-tolerant query —
  // the `booking_urls` column may not exist yet (the migration is manual).
  // See src/lib/cinema/booking-urls.ts.
  const bookingUrls = await getBookingUrlsByMovie(movies.map((m) => m.id));
  const moviesWithUrls = movies.map((movie) => {
    const urls = bookingUrls[movie.id];
    return urls ? { ...movie, booking_urls: urls } : movie;
  });

  return (
    <HomePageClient
      initialMovies={moviesWithUrls}
      initialTodayEvents={todayEvents}
      initialInternationalEvents={liveEventCounts.internationalEvents}
      initialInternationalCountries={internationalCountries}
      initialSurpriseData={surpriseData}
      initialLiveEventCounts={liveEventCounts}
      initialLiveEvents={liveEvents.live}
      initialStartingSoonEvents={liveEvents.soon}
    />
  );
}

// Metadata for SEO
export const metadata = {
  title: 'Bahrain Nights | Events, Venues, Cinema & Nightlife in Bahrain',
  description: "Discover Bahrain's best events, venues, cinema, nightlife, and dining. Your curated guide to everything happening in the Kingdom. Go Out. Live More.",
  keywords: ['Bahrain Nights', 'events in Bahrain', 'nightlife in Bahrain', 'things to do in Bahrain', 'venues in Bahrain', 'cinema Bahrain'],
  alternates: {
    canonical: 'https://www.bahrainnights.com',
  },
  openGraph: {
    title: 'Bahrain Nights | Events, Venues & Nightlife in Bahrain',
    description: "Your curated guide to Bahrain's best experiences",
    url: 'https://www.bahrainnights.com',
    siteName: 'Bahrain Nights',
    type: 'website',
    images: [
      {
        url: 'https://www.bahrainnights.com/og-image.png',
        width: 1200,
        height: 630,
        alt: 'Bahrain Nights - Events, Venues & Nightlife in Bahrain',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Bahrain Nights | Events, Venues & Nightlife in Bahrain',
    description: "Your curated guide to Bahrain's best experiences",
    images: ['https://www.bahrainnights.com/og-image.png'],
  },
};
