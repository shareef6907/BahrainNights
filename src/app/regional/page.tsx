import { hasPlayableTrailer } from '@/lib/cinema/trailer';
import { endAtAfterNow } from '@/lib/utils/event-filter';
import { displayTitleFor } from '@/lib/cinema/film-identity';
import { OG_IMAGE } from '@/lib/og';
import { Metadata } from 'next';
import { getAdminClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getLiveEventCounts } from '@/lib/events/counts';
import { InternationalEvent } from '@/lib/international-events';
import { RegionalPageClient } from './RegionalPageClient';

export const metadata: Metadata = {
  title: 'Regional Events - Middle East Entertainment Guide',
  description: 'Discover the best events, concerts, and experiences across Bahrain, UAE, Saudi Arabia, Qatar, and UK. Your complete guide to entertainment in the Middle East.',
  keywords: ['middle east events', 'dubai events', 'saudi arabia events', 'qatar events', 'uae concerts', 'regional entertainment', 'gulf events'],
  openGraph: {
    title: 'Regional Events',
    description: 'Your guide to the best events and experiences across the Middle East',
    url: 'https://www.bahrainnights.com/regional',
    type: 'website',
  images: [OG_IMAGE],
  },
  alternates: {
    canonical: 'https://www.bahrainnights.com/regional',
  },
};

// Force dynamic rendering - page needs real-time data
export const dynamic = 'force-dynamic';

// Unified interface for both events and blog articles
export interface RegionalItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  featured_image: string | null;
  country: string;
  city: string | null;
  category: string;
  event_date: string | null;
  event_end_date: string | null;
  event_venue: string | null;
  affiliate_url: string | null;
  // For display purposes
  read_time_minutes?: number;
  view_count?: number;
  published_at?: string;
  is_featured?: boolean;
  isEvent?: boolean; // To distinguish events from articles
}

/*
 * THE REGIONAL PAGE'S EVENT LIST — THE SHARED INTERNATIONAL DATASET.
 *
 * This used to be its own query: published + active + "starts today or
 * later" + "not ended", with no country filter and no six-month window. That
 * is a THIRD definition of "international event", and it disagreed with the
 * /international page (which applies the window) and with the hero's
 * counter (which applied yet another rule).
 *
 * Now it is the same list the /international page renders and the hero
 * counts, so the page, the list and the number cannot drift apart.
 */
async function getUpcomingEvents(events: InternationalEvent[]): Promise<RegionalItem[]> {
  try {
    return events.map((e) => ({
      id: e.id,
      title: e.title,
      slug: e.slug,
      excerpt: e.description?.substring(0, 200) || '',
      featured_image: e.cover_url || e.featured_image,
      country: e.country || 'Unknown',
      city: e.city,
      category: e.category || 'event',
      event_date: e.start_date || e.date,
      event_end_date: e.end_date,
      event_venue: e.venue_name,
      affiliate_url: e.affiliate_url,
      is_featured: (e as unknown as { is_featured?: boolean }).is_featured,
      isEvent: true,
    }));
  } catch (err) {
    console.error('Events exception:', err);
    return [];
  }
}


// Fetch unique countries from events for dynamic country tabs
async function getUniqueCountries(): Promise<string[]> {
  const today = new Date().toISOString().split('T')[0];
  
  try {
    const { data, error } = await supabaseAdmin
      .from('events')
      .select('country')
      .eq('status', 'published')
      .eq('is_active', true)
      .or(`start_date.gte.${today},date.gte.${today}`)
      .not('country', 'is', null);

    if (error) {
      console.error('Error fetching countries:', error);
      return [];
    }

    const countries = [...new Set(data?.map(e => e.country).filter(Boolean))];
    return countries as string[];
  } catch (error) {
    console.error('Error fetching countries:', error);
    return [];
  }
}

// Fetch blog articles (non-event content)
async function getBlogArticles(): Promise<RegionalItem[]> {
  try {
    const supabase = getAdminClient();
    const today = new Date().toISOString().split('T')[0];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: articles, error } = await (supabase as any)
      .from('blog_articles')
      .select('id, title, slug, excerpt, featured_image, country, city, category, read_time_minutes, view_count, published_at, is_featured, event_date, event_end_date, event_venue, affiliate_url')
      .eq('status', 'published')
      .order('published_at', { ascending: false })
      .limit(50);

    if (error) {
      console.error('Blog articles fetch error:', error);
      return [];
    }

    // Filter out past events from articles
    const filtered = (articles || []).filter((a: any) => {
      const eventEndDate = a.event_end_date ? new Date(a.event_end_date) : null;
      const eventDate = a.event_date ? new Date(a.event_date) : null;
      const relevantDate = eventEndDate || eventDate;
      if (!relevantDate) return true;
      return relevantDate >= new Date(today);
    });

    return filtered.map((a: any) => ({
      id: a.id,
      title: a.title,
      slug: a.slug,
      excerpt: a.excerpt || '',
      featured_image: a.featured_image,
      country: a.country || 'Unknown',
      city: a.city,
      category: a.category || 'article',
      read_time_minutes: a.read_time_minutes,
      view_count: a.view_count,
      published_at: a.published_at,
      is_featured: a.is_featured,
      event_date: a.event_date || null,
      event_end_date: a.event_end_date || null,
      event_venue: a.event_venue || null,
      affiliate_url: a.affiliate_url || null,
      isEvent: false,
    }));
  } catch (err) {
    console.error('Blog articles exception:', err);
    return [];
  }
}

// Helper to filter items by city/country
function filterByLocation(items: RegionalItem[], cities: string[], countries: string[] = []): RegionalItem[] {
  return items.filter(item => {
    const cityMatch = cities.some(c => 
      item.city?.toLowerCase().includes(c.toLowerCase())
    );
    const countryMatch = countries.some(c => 
      item.country?.toLowerCase() === c.toLowerCase()
    );
    return cityMatch || countryMatch;
  });
}

export interface RegionalTrailerFilm {
  id: string;
  title: string;
  synopsis?: string;
  genre?: string[];
  trailer_key?: string;
  poster_url?: string;
  backdrop_url?: string;
}

/**
 * Fetch the trailer films for the header hero ON THE SERVER.
 *
 * Previously the regional header fetched /api/cinema/trailers from the client,
 * which meant the trailer iframe was created late (and the film titles were
 * missing from the server-rendered HTML). Resolving the list here keeps the
 * titles in the SSR payload and lets the hero render its poster immediately.
 */
async function getRegionalTrailerFilms(): Promise<RegionalTrailerFilm[]> {
  try {
    const { data, error } = await supabaseAdmin
      .from('movies')
      .select('id, title, synopsis, genre, trailer_key, trailer_url, poster_url, backdrop_url')
      .eq('is_now_showing', true)
      .not('trailer_key', 'is', null)
      .order('release_date', { ascending: false })
      .limit(8);

    if (error) {
      console.error('Regional trailer fetch error:', error);
      return [];
    }

    const films = (data || [])
      .map((m) => {
        const row = m as unknown as {
          id: string;
          title: string;
          synopsis: string | null;
          genre: string[] | null;
          trailer_key: string | null;
          trailer_url: string | null;
          poster_url: string | null;
          backdrop_url: string | null;
        };
        return {
          id: row.id,
          // The display title: an explicit alias wins over the stored
          // spelling, so a mangled title and its twin show the same, correct
          // name. The same rule the cinema page uses.
          title: displayTitleFor(row.title),
          synopsis: row.synopsis ?? undefined,
          genre: row.genre ?? undefined,
          trailer_key: row.trailer_key ?? row.trailer_url ?? undefined,
          poster_url: row.poster_url ?? undefined,
          backdrop_url: row.backdrop_url ?? undefined,
        } satisfies RegionalTrailerFilm;
      })
      /*
       * Only a film whose trailer can ACTUALLY PLAY enters the rotation.
       *
       * The old check was "is trailer_key set", which is not the same thing:
       * a value that is not a playable YouTube id passes that check and then
       * renders the hero as a still photo with a dead play button.
       */
      .filter((f) => hasPlayableTrailer(f.trailer_key));

    return films;
  } catch (err) {
    console.error('Regional trailer exception:', err);
    return [];
  }
}

export default async function RegionalPage() {
  // Fetch events, blog articles, live counts, and countries in parallel
  const [articles, liveCounts, countries, trailerFilms] = await Promise.all([
    getBlogArticles(),
    getLiveEventCounts(),
    getUniqueCountries(),
    getRegionalTrailerFilms(),
  ]);

  // THE EVENT LIST — the same shared dataset the counts came from.
  const events = await getUpcomingEvents(liveCounts.internationalEvents);

  // Combine all items
  const allItems = [...events, ...articles];

  // Featured items (prioritize events with is_featured)
  const featured = allItems
    .filter(item => item.is_featured)
    .slice(0, 10);

  // Group by location - EVENTS FIRST, then articles
  // Bahrain
  const bahrain = filterByLocation(allItems, ['manama', 'bahrain'], ['Bahrain']);
  
  // Dubai
  const dubai = filterByLocation(allItems, ['dubai'], []);
  
  // Abu Dhabi  
  const abuDhabi = filterByLocation(allItems, ['abu dhabi', 'abu-dhabi', 'yas island'], []);
  
  // Saudi Arabia - Riyadh
  const riyadh = filterByLocation(allItems, ['riyadh'], []);
  
  // Saudi Arabia - Jeddah
  const jeddah = filterByLocation(allItems, ['jeddah'], []);
  
  // Saudi Arabia - AlUla & other cities
  const saudiOther = filterByLocation(allItems, ['alula', 'al-ula', 'dammam', 'khobar'], ['Saudi Arabia'])
    .filter(item => !riyadh.includes(item) && !jeddah.includes(item));
  
  // Qatar - Doha
  const doha = filterByLocation(allItems, ['doha'], ['Qatar']);
  
  // Kuwait
  const kuwait = filterByLocation(allItems, ['kuwait city', 'kuwait'], ['Kuwait']);
  
  // Oman
  const oman = filterByLocation(allItems, ['muscat'], ['Oman']);
  
  // Egypt
  const egypt = filterByLocation(allItems, ['cairo', 'giza', 'alexandria'], ['Egypt']);
  
  // UK - London
  const london = filterByLocation(allItems, ['london'], ['UK', 'United Kingdom']);

  // Trending (most viewed articles + featured events)
  const trending = [...allItems]
    .sort((a, b) => {
      // Prioritize featured items
      if (a.is_featured && !b.is_featured) return -1;
      if (!a.is_featured && b.is_featured) return 1;
      // Then by view count
      return (b.view_count || 0) - (a.view_count || 0);
    })
    .slice(0, 15);

  // Latest (most recent by date)
  const latest = [...allItems]
    .sort((a, b) => {
      const dateA = a.event_date || a.published_at || '';
      const dateB = b.event_date || b.published_at || '';
      return dateB.localeCompare(dateA);
    })
    .slice(0, 15);

  // Check if we have content
  const hasContent = allItems.length > 0;

  return (
    <RegionalPageClient
      featured={featured}
      bahrain={bahrain}
      dubai={dubai}
      abuDhabi={abuDhabi}
      riyadh={riyadh}
      jeddah={jeddah}
      saudiOther={saudiOther}
      doha={doha}
      kuwait={kuwait}
      oman={oman}
      egypt={egypt}
      london={london}
      trending={trending}
      latest={latest}
      hasContent={hasContent}
      totalEvents={events.length}
      localEvents={liveCounts.local}
      gccUkEvents={liveCounts.international}
      uniqueCountries={countries}
      trailerFilms={trailerFilms}
    />
  );
}
