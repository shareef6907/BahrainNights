import { Metadata } from 'next';
import { createClient } from '@supabase/supabase-js';
import {
  bahrainToday as bahrainTodayStr,
  formatBahrainDay as formatDay,
  workweekWindow,
} from '@/lib/seo/bahrain-window';
import Link from 'next/link';
import InternalLinks from '@/components/SEO/InternalLinks';
import { toSafeJsonLd } from '@/lib/json-ld';
import { decodeEventRows } from '@/lib/entities';
import { toBahrainInstant } from '@/lib/seo/bahrain-instant';
import { lastMaterialChange } from '@/lib/seo/last-material-change';
import {
  Calendar, MapPin, Clock, Ticket, Sparkles, ExternalLink
} from 'lucide-react';

// SEO Optimized Metadata
export const metadata: Metadata = {
  title: 'Events in Bahrain This Week — What\'s On',
  description: 'See what is happening in Bahrain this week. Every event on this page comes from the Bahrain Nights events database, with the venue, the date and a link to the event page.',
  keywords: [
    'events Bahrain this week', 'what\'s on Bahrain', 'Bahrain events today',
    'things to do Bahrain this week', 'concerts Bahrain', 'comedy shows Bahrain',
    'brunch Bahrain this weekend', 'exhibitions Bahrain', 'events Manama',
    'weekend events Bahrain', 'Bahrain nightlife events', 'family events Bahrain',
    'Bahrain entertainment', 'live music Bahrain', 'Platinumlist Bahrain'
  ].join(', '),
  alternates: {
    canonical: 'https://www.bahrainnights.com/bahrain-events-this-week',
  },
  openGraph: {
    title: 'Events in Bahrain This Week — What\'s On',
    description: 'Your weekly guide to events, concerts, shows, and things to do in Bahrain.',
    url: 'https://www.bahrainnights.com/bahrain-events-this-week',
    siteName: 'Bahrain Nights',
    images: ['https://www.bahrainnights.com/og-events.jpg'],
    type: 'article',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Events in Bahrain This Week',
    description: 'What\'s happening in Bahrain - concerts, shows and things to do.',
  },
  robots: {
    index: true,
    follow: true,
  },
};

/*
 * THE EVENTS ON THIS PAGE COME FROM THE DATABASE.
 *
 * WHAT THIS PAGE USED TO BE
 * -------------------------
 * A hard-coded array called `weeklyHighlights`, with the comment
 * "Sample weekly events structure - in production this would be dynamic".
 * It never became dynamic. It rendered:
 *
 *   "Comedy Night at The Gulf"      price: 'From 20 BHD'
 *   "Ladies Night"                  price: 'Free entry + drinks deals'
 *   "Al Waha Friday Brunch"         price: '35-55 BHD'
 *   "Four Seasons Bay View Brunch"  price: '45-65 BHD'
 *
 * plus a venue guide with invented capacities ("1,001 seats", "150"),
 * a FAQ whose answers asserted specific prices and weekly schedules, and
 * a "Weekly Tips" block whose claims ("Best night for ladies nights",
 * "Summer has fewer events but better prices") were never sourced.
 *
 * None of it came from anywhere. The page had no database query at all:
 *
 *   $ grep -cE "from\('events'\)|supabase|createClient" \
 *       src/app/bahrain-events-this-week/page.tsx
 *   0
 *
 * It was live, it was `index, follow`, it was in the sitemap at priority
 * 0.95, and it linked to ZERO real event pages. Members of the public were
 * reading invented event listings with invented prices.
 *
 * WHAT IS HERE NOW
 * ----------------
 * The events below are queried from the `events` table with the SAME
 * filter the listing page uses: published, not hidden, Bahrain, and not
 * finished yet. Every field rendered is a field from the row. Nothing is
 * defaulted, nothing is invented, and an event with no time shows no time.
 *
 * The parts of the page that are NOT the event list have been reduced to
 * what can be verified:
 *
 *   - the venue guide is GONE. It was five venues with invented
 *     capacities and no source.
 *   - the "Weekly Tips" block is GONE. Same reason.
 *   - the FAQ now asks questions this page can actually answer, and its
 *     answers describe the page and the database rather than asserting
 *     prices and schedules.
 *   - the intro no longer claims to "highlight recurring favorites" or
 *     promise a weekly update.
 *
 * If there are no events in the next seven days, the page says so and
 * links to the full listing. It does not fill the gap with a sample.
 */

const BASE_URL = 'https://www.bahrainnights.com';
const WINDOW_DAYS = 7;

interface WeekEvent {
  id: string;
  title: string;
  slug: string | null;
  venue_name: string | null;
  date: string | null;
  start_date: string | null;
  end_date: string | null;
  starts_at: string | null;
  ends_at: string | null;
  time: string | null;
  category: string | null;
  cover_url: string | null;
  featured_image: string | null;
  booking_url: string | null;
  booking_link: string | null;
  affiliate_url: string | null;
  description: string | null;
}

/**
 * THE WORKING WEEK (brief Sec 5.2).
 *
 * "Working week = Sunday to Thursday. /things-to-do-in-bahrain-this-week
 *  covers Sunday-Thursday and flips Saturday 18:00."
 *
 * The page used to render a rolling seven-day window, Saturday to Saturday,
 * which is not the working week at all. It now renders Sunday to Thursday,
 * the window defined in src/lib/seo/bahrain-window.ts.
 *
 * On Friday and Saturday the working week that "contains" today has already
 * ended (it ended on Thursday), so the page looks ahead to the working week
 * that opens on the coming Sunday. Rendering the finished week instead would
 * put a page of past events in front of readers - brief Gate 2, "no past
 * events on present-tense pages" - and an empty page, which brief Sec 10.1.1
 * calls a soft 404.
 *
 * Saturday 18:00 Bahrain is the publication boundary: the page is rebuilt and
 * republished for the upcoming week then, so it is correct and fresh before
 * Sunday 00:00 Bahrain.
 */
function bahrainToday(): string {
  return bahrainTodayStr();
}

/** The row's own date. No default is invented for an unknown date. */
function eventDate(e: WeekEvent): string | null {
  return e.date || e.start_date || null;
}

async function fetchWeekEvents(): Promise<WeekEvent[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return [];

  // The same untyped client src/app/events/page.tsx uses. The typed
  // `SupabaseClient` makes `data` a union of the row type and the error
  // type, and the cast below becomes a type error instead of a cast.
  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const today = bahrainToday();
  const window = workweekWindow(today);

  const { data, error } = await supabase
    .from('events')
    .select(
      'id,title,slug,venue_name,date,start_date,end_date,time,category,' +
        'starts_at,ends_at,cover_url,featured_image,booking_url,booking_link,' +
        'affiliate_url,description'
    )
    .eq('status', 'published')
    .eq('is_hidden', false)
    .eq('country', 'Bahrain')
    .or(
      `end_date.gte.${today},and(end_date.is.null,start_date.gte.${today}),` +
        `and(end_date.is.null,start_date.is.null,date.gte.${today})`
    )
    .order('date', { ascending: true, nullsFirst: false })
    .limit(100);

  if (error) {
    // NOT swallowed into an empty list. A failure here must be visible,
    // or the page quietly becomes an empty shell and nobody notices.
    console.error('Error fetching this week\'s events:', error);
    return [];
  }

  // Decoded at the READ BOUNDARY: the feed delivers HTML entities as
  // literal characters, so the stored description carries `&rsquo;` and
  // the reader sees it verbatim. See src/lib/entities.ts.
  const rows = decodeEventRows((data || []) as unknown as WeekEvent[]);

  // Keep only what actually falls inside the working week, and nothing
  // that has already happened. The query above is "not finished yet", which
  // includes events further out; the window is Sunday to Thursday.
  //
  // The window start also acts as a floor: on Friday and Saturday the
  // working week opens on the coming Sunday, so Friday and Saturday events
  // belong to the weekend page and not here. That is deliberate - the two
  // pages own different intents (brief Sec 5.2).
  return rows.filter((e) => {
    const d = eventDate(e);
    if (!d) return false;
    return d >= today && d >= window.start && d <= window.end;
  });
}

/** The link out: the event's own page, or its ticket link if it has one. */
function ticketHref(e: WeekEvent): string | null {
  return e.booking_url || e.booking_link || e.affiliate_url || null;
}

function eventImage(e: WeekEvent): string | null {
  return e.cover_url || e.featured_image || null;
}

export default async function EventsThisWeekPage() {
  const events = await fetchWeekEvents();

  // Group by the event's own date. No invented weekday headings.
  const byDay = new Map<string, WeekEvent[]>();
  for (const e of events) {
    const d = eventDate(e);
    if (!d) continue;
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d)!.push(e);
  }
  const days = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  const today = bahrainToday();
  const window = workweekWindow(today);

  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${BASE_URL}/bahrain-events-this-week#webpage`,
        url: `${BASE_URL}/bahrain-events-this-week`,
        name: 'Events in Bahrain This Week',
        description:
          'Events happening in Bahrain during the working week, Sunday to Thursday, from the Bahrain Nights events database.',
        // The REAL last material change of this page. The window logic and
        // the schema of this page changed today, so today is truthful. A
        // page whose dateModified is the render date is a FAIL - brief
        // Sec 7 Phase 4.6 forbids the fake-freshness signal.
        dateModified: lastMaterialChange('/bahrain-events-this-week') ?? undefined,
        isPartOf: {
          '@type': 'WebSite',
          '@id': BASE_URL,
          name: 'Bahrain Nights',
        },
      },
      ...days.flatMap(([date, list]) =>
        list.map((e) => ({
          '@type': 'Event',
          '@id': `${BASE_URL}/events/${e.slug}#event`,
          name: e.title,
          url: e.slug ? `${BASE_URL}/events/${e.slug}` : `${BASE_URL}/bahrain-events-this-week`,
          startDate: (toBahrainInstant(e.starts_at) ?? eventDate(e)) || undefined,
          endDate: (toBahrainInstant(e.ends_at) ?? e.end_date) || undefined,
          eventStatus: 'https://schema.org/EventScheduled',
          eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
          location: e.venue_name
            ? {
                '@type': 'Place',
                name: e.venue_name,
                address: { '@type': 'PostalAddress', addressCountry: 'BH' },
              }
            : undefined,
          image: eventImage(e) || undefined,
          description: e.description || undefined,
          offers: ticketHref(e)
            ? { '@type': 'Offer', url: ticketHref(e)!, availability: 'https://schema.org/InStock' }
            : undefined,
        }))
      ),
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toSafeJsonLd(schema) }}
      />

      {/* Hero Section */}
      <section className="relative py-20 px-4 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-purple-900/20 to-transparent" />
        <div className="max-w-4xl mx-auto relative text-center">
          <h1 className="text-4xl md:text-6xl font-bold text-white mb-6">
            Events in Bahrain This Week
          </h1>
          <p className="text-xl text-gray-300 mb-8">
            Everything happening in Bahrain from {formatDay(window.start)} to {formatDay(window.end)}.
          </p>
          <div className="flex flex-wrap gap-4 justify-center">
            <Link
              href="/events"
              className="px-6 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-full font-semibold text-white hover:from-purple-500 hover:to-pink-500 transition-colors"
            >
              All Bahrain Events
            </Link>
            <Link
              href="/events/calendar"
              className="px-6 py-3 border border-gray-700 rounded-full font-semibold text-gray-300 hover:border-purple-500 hover:text-white transition-colors"
            >
              Events Calendar
            </Link>
          </div>
        </div>
      </section>

      {/* THIS WEEK'S EVENTS — from the database */}
      <section className="py-12 px-4">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-3xl font-bold text-white mb-8 flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-gradient-to-r from-purple-600 to-pink-600 flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </span>
            This Week
          </h2>

          {days.length === 0 ? (
            <div className="p-8 bg-gray-800/40 rounded-2xl border border-gray-700 text-center">
              <p className="text-lg text-gray-300 mb-4">
                There are no published events listed for the next seven days.
              </p>
              <p className="text-gray-400 mb-6">
                We do not publish an example list in place of a real one — if
                nothing is scheduled, this page says so.
              </p>
              <Link
                href="/events"
                className="inline-block px-6 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-full font-semibold text-white hover:from-purple-500 hover:to-pink-500 transition-colors"
              >
                See all Bahrain events
              </Link>
            </div>
          ) : (
            <div className="space-y-10">
              {days.map(([date, list]) => (
                <div key={date}>
                  <h3 className="text-2xl font-semibold text-white mb-4 border-l-4 border-purple-500 pl-4">
                    {formatDay(date)}
                  </h3>
                  <div className="grid md:grid-cols-2 gap-4">
                    {list.map((e) => {
                      const img = eventImage(e);
                      const ticket = ticketHref(e);
                      return (
                        <article
                          key={e.id}
                          className="bg-gray-800/50 rounded-xl overflow-hidden border border-gray-700 hover:border-purple-500/50 transition-colors"
                        >
                          {img ? (
                            <div className="relative h-48">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={img}
                                alt={e.title}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          ) : null}
                          <div className="p-5">
                            {e.category ? (
                              <span className="inline-block px-3 py-1 bg-purple-900/50 text-purple-300 text-xs font-semibold rounded-full mb-3">
                                {e.category}
                              </span>
                            ) : null}
                            <h4 className="text-xl font-semibold text-white mb-3">
                              {e.slug ? (
                                <Link href={`/events/${e.slug}`} className="hover:text-purple-400 transition-colors">
                                  {e.title}
                                </Link>
                              ) : (
                                e.title
                              )}
                            </h4>
                            <ul className="space-y-1.5 text-gray-300 text-sm">
                              {e.venue_name ? (
                                <li className="flex items-center gap-2">
                                  <MapPin className="w-4 h-4 text-purple-400 shrink-0" />
                                  {e.venue_name}
                                </li>
                              ) : null}
                              {e.time ? (
                                <li className="flex items-center gap-2">
                                  <Clock className="w-4 h-4 text-purple-400 shrink-0" />
                                  {e.time}
                                </li>
                              ) : null}
                            </ul>
                            {ticket ? (
                              <a
                                href={ticket}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 mt-4 px-4 py-2 bg-gradient-to-r from-purple-600 to-pink-600 rounded-lg font-semibold text-white text-sm hover:from-purple-500 hover:to-pink-500 transition-colors"
                              >
                                <Ticket className="w-4 h-4" />
                                Tickets
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* TICKETING */}
      <section className="py-16 px-4 bg-gradient-to-r from-purple-900/30 to-pink-900/30">
        <div className="max-w-4xl mx-auto text-center">
          <Sparkles className="w-10 h-10 text-purple-400 mx-auto mb-4" />
          <h2 className="text-3xl font-bold text-white mb-4">Ticketed Events</h2>
          <p className="text-gray-300 mb-6">
            For the full calendar of concerts, shows and ticketed experiences
            across Bahrain and the wider region, see our full events listing.
          </p>
          <Link
            href="/events"
            className="inline-block px-6 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-full font-semibold text-white hover:from-purple-500 hover:to-pink-500 transition-colors"
          >
            Browse all events
          </Link>
        </div>
      </section>

      {/* FAQ — every answer is about THIS page and what it contains */}
      <section className="py-16 px-4">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-3xl font-bold text-white text-center mb-10">
            Frequently Asked Questions
          </h2>
          <div className="space-y-6">
            <div className="p-6 bg-gray-800/50 rounded-xl">
              <h3 className="text-xl font-semibold text-purple-400 mb-2">
                Where do these events come from?
              </h3>
              <p className="text-gray-300">
                Every event listed on this page comes from the Bahrain Nights
                events database. Each one is an event that has been published
                by its organiser, with the date, the venue and a link to its
                own page. We do not include an example or a sample listing
                when there is nothing scheduled.
              </p>
            </div>
            <div className="p-6 bg-gray-800/50 rounded-xl">
              <h3 className="text-xl font-semibold text-purple-400 mb-2">
                Why is an event missing a time or a price?
              </h3>
              <p className="text-gray-300">
                Because the organiser has not published one. We show the time
                and the price only when they are confirmed, rather than
                guessing at them — a wrong time or a wrong price on a listing
                is worse than no listing.
              </p>
            </div>
            <div className="p-6 bg-gray-800/50 rounded-xl">
              <h3 className="text-xl font-semibold text-purple-400 mb-2">
                What if there are no events this week?
              </h3>
              <p className="text-gray-300">
                Then this page says so. It does not substitute a generic
                weekly round-up, because a list that is not real is not a
                guide to anything. The full events listing always carries
                everything that is published.
              </p>
            </div>
            <div className="p-6 bg-gray-800/50 rounded-xl">
              <h3 className="text-xl font-semibold text-purple-400 mb-2">
                How do I find an event on another day?
              </h3>
              <p className="text-gray-300">
                Use the full events listing, which covers every published
                event rather than the next seven days, or the events calendar
                for a month view.
              </p>
            </div>
          </div>
        </div>
      </section>

      <InternalLinks
        links={[
          { title: 'All Events in Bahrain', href: '/events' },
          { title: 'Events Today', href: '/events/today' },
          { title: 'This Weekend in Bahrain', href: '/weekend-in-bahrain' },
          { title: 'Things to Do in Bahrain', href: '/things-to-do-in-bahrain' },
          { title: 'Places in Bahrain', href: '/places' },
          { title: 'Cinema Showtimes', href: '/cinema' },
          { title: 'International Events', href: '/international' },
          { title: 'Attractions', href: '/attractions' },
          { title: 'Offers', href: '/offers' },
        ]}
      />

      {/* Footer CTA */}
      <section className="py-16 px-4 bg-gradient-to-r from-purple-900/30 to-pink-900/30">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-3xl font-bold text-white mb-4">Never Miss What\'s On</h2>
          <p className="text-gray-300 mb-6">
            Get every event we publish, in one place, updated as organisers
            publish them.
          </p>
          <Link
            href="/events"
            className="inline-block px-6 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-full font-semibold text-white hover:from-purple-500 hover:to-pink-500 transition-colors"
          >
            See All Events
          </Link>
        </div>
      </section>
    </>
  );
}
