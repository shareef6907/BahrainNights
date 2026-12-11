import { OG_IMAGES } from '@/lib/og';
import { Suspense } from 'react';
import { createClient } from '@supabase/supabase-js';
import { applyLocalEventFilter } from '@/lib/events/counts';
import EventsPageClient, { Event, Attraction } from '@/components/events/EventsPageClient';
import InternationalEventsSection from '@/components/events/InternationalEventsSection';
import EventListSchema from '@/components/SEO/EventListSchema';
import BreadcrumbSchema from '@/components/SEO/BreadcrumbSchema';
import InternalLinks, { guideLinks, placeLinks, eventLinks, dedupeLinks } from '@/components/SEO/InternalLinks';
import EventServicesPromo from '@/components/events/EventServicesPromo';
import { parseDate, toISODateString, todayInBahrain, formatEventDateForDisplay } from '@/lib/utils/date';
import { endAtAfterNow } from '@/lib/utils/event-filter';
import { PUBLIC_EVENT_LISTING_SELECT, PUBLIC_EVENT_LISTING_FIELDS, PUBLIC_ATTRACTION_LISTING_SELECT } from '@/lib/public-fields';
import { decodeEventRows, decodeAttractionRows } from '@/lib/entities';
import { toBahrainInstant } from '@/lib/seo/bahrain-instant';
import LastVerified from '@/lib/seo/last-verified';

// Force dynamic rendering to ensure fresh data on every request
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Create Supabase client directly to ensure service role key is used
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

// Category color mapping
function getCategoryColor(category: string): string {
  const colors: Record<string, string> = {
    music: 'bg-purple-500',
    dining: 'bg-orange-500',
    family: 'bg-green-500',
    arts: 'bg-pink-500',
    sports: 'bg-blue-500',
    nightlife: 'bg-indigo-500',
    business: 'bg-gray-500',
    wellness: 'bg-teal-500',
    shopping: 'bg-yellow-500',
    community: 'bg-red-500',
  };
  return colors[category?.toLowerCase()] || 'bg-purple-500';
}

// Helper: Normalize date to ISO format (YYYY-MM-DD) - timezone-safe
function normalizeToISODate(dateStr: string | null | undefined): string {
  if (!dateStr) return '';

  // If already in ISO format (YYYY-MM-DD), return as-is
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return dateStr;
  }
  
  // Strip time component if present (e.g., "2025-02-15T00:00:00")
  if (/^\d{4}-\d{2}-\d{2}T/.test(dateStr)) {
    return dateStr.split('T')[0];
  }

  // Use timezone-safe parsing
  const date = parseDate(dateStr);
  if (!date) return '';
  
  // Check if year needs correction (for dates like "Dec 29" parsed with wrong year)
  const year = date.getFullYear();
  const currentYear = new Date().getFullYear();

  if (year < currentYear - 1) {
    // Date was parsed with wrong year, assume current or next year
    const month = date.getMonth();
    const day = date.getDate();
    const currentMonth = new Date().getMonth();

    // If the month is before current month, assume next year
    const targetYear = month < currentMonth ? currentYear + 1 : currentYear;
    return toISODateString(new Date(targetYear, month, day));
  }

  return toISODateString(date);
}

// Fetch all published events on the server
async function getEvents(): Promise<Event[]> {
  // Create Supabase client with service role key
  const supabase = createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });

  /*
   * TODAY, IN ASIA/BAHRAIN, AT DATE GRANULARITY.
   *
   * `new Date().toISOString().split('T')[0]` is the UTC date. Bahrain is
   * UTC+3, so between 21:00 and 24:00 UTC the UTC date is already
   * TOMORROW in Bahrain. Comparing an event's date against the UTC date
   * drops today's evening events for three hours a day.
   *
   * The date must be Bahrain's calendar date, as YYYY-MM-DD, because the
   * stored `date` / `start_date` / `end_date` columns are calendar dates,
   * not timestamps.
   */
  const today = todayInBahrain();

  /*
   * THE UPCOMING FILTER, IN THE DATABASE.
   *
   * An event is upcoming when `end_at > now()`.
   *
   * WHY A TIMESTAMP AND NOT A DATE
   * ------------------------------
   * An event that runs from 20:00 Friday to 03:00 Saturday is stored as
   * start_date = Friday, end_date = Saturday, because it crosses midnight.
   * A date-granular filter - `end_date >= today` - keeps it until 23:59 on
   * Saturday, long after the party finished. At 08:46 on Saturday the page
   * was still showing five such events.
   *
   * A DATE CANNOT EXPRESS "ENDED AT 03:00". Only a timestamp can.
   *
   * `now()` is evaluated by the DATABASE, on the server, per request. A
   * visitor in another time zone sees the same list, because the boundary
   * is not computed from their browser clock.
   *
   * ZERO GRACE PERIOD: an event ending 03:00 disappears at 03:00:01.
   *
   * The `end_at` column is NOT NULL and every row has been backfilled, so
   * there is no fallback chain to get wrong. A row with a null end_at
   * would be EXPIRED - fail closed, never open.
   */
  /*
   * THE SHARED LOCAL EVENT FILTER.
   *
   * The counter and this listing must never disagree, so neither of them
   * writes its own filter: both call `applyLocalEventFilter()`.
   */
  const { data, error } = await applyLocalEventFilter(
    supabase
      .from('events')
      .select(PUBLIC_EVENT_LISTING_SELECT)
  )
      .order('end_at', { ascending: true, nullsFirst: false })
      .order('id', { ascending: true });

  if (error) {
    /*
     * THE MIGRATION HAS NOT BEEN RUN YET.
     *
     * `end_at` does not exist until Shareef runs
     * docs/sql/2026-11-28-add-events-timestamps.sql. Until then the
     * timestamp filter cannot work, and the page must NOT be empty - an
     * empty events page is worse than the bug it is fixing.
     *
     * So the filter falls back to the old date-granular one, and says so
     * loudly in the log. The moment the migration is run, this branch is
     * never taken.
     */
    /*
     * WHICH COLUMN IS MISSING?
     *
     * PostgREST reports the FIRST missing column in the SELECT list, and
     * the select list is alphabetical-ish, so `starts_at` is reported
     * before `end_at`. Matching on `end_at` alone therefore missed the
     * case entirely.
     *
     * All three new columns are checked.
     */
    const missingEndAt =
      /column events\.(end_at|starts_at|is_overnight) does not exist/i.test(
        error.message
      ) || /column .*(end_at|starts_at|is_overnight)/i.test(error.message);
    if (missingEndAt) {
      console.error(
        '[events] The end_at column is missing - running the migration ' +
          'docs/sql/2026-11-28-add-events-timestamps.sql is required. ' +
          'Falling back to the DATE filter until then, so the page is not empty.'
      );
      /*
       * The fallback must NOT select `end_at`, `starts_at` or
       * `is_overnight`: PostgREST rejects the WHOLE select when one column
       * does not exist, so selecting them here would fail with the same
       * error as the query we are recovering from.
       *
       * `mapEvents` already tolerates their absence.
       */
      const fallback = await supabase
        .from('events')
        .select(
          PUBLIC_EVENT_LISTING_FIELDS.filter(
            (f) => !['end_at', 'starts_at', 'is_overnight'].includes(f)
          ).join(',')
        )
        .eq('status', 'published')
        .eq('is_hidden', false)
        .eq('country', 'Bahrain')
        .or(
          [
            `end_date.gte.${today}`,
            `and(end_date.is.null,start_date.gte.${today})`,
            `and(end_date.is.null,start_date.is.null,date.gte.${today})`,
          ].join(',')
        )
        .order('start_date', { ascending: true, nullsFirst: false })
        .order('id', { ascending: true });
      if (!fallback.error && fallback.data) {
        return mapEvents(fallback.data);
      }
    }
    console.error('Error fetching events:', error);
    return [];
  }

  if (!data || data.length === 0) {
    return [];
  }

  return mapEvents(data);
}

/**
 * Map the raw event rows into the shape the page renders.
 *
 * Split out of the query so the fallback path can use exactly the same
 * mapping - the only difference between the two paths is the FILTER.
 *
 * THE DESCRIPTIONS ARE DECODED HERE.
 *
 * This page queries `events` DIRECTLY rather than through `lib/db/events`,
 * so it does not get the data-layer decode. This mapping is the one place
 * every row on this page passes through, so decoding here covers both the
 * main query and the fallback query above.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapEvents(data: any[]) {
  return decodeEventRows(data).map((event: any) => {
    // Handle date formatting - support both date and start_date fields
    const eventDate = event.date || event.start_date;
    const rawDate = normalizeToISODate(eventDate); // Normalize to ISO format for filtering
    /*
     * The display date.
     *
     * The YEAR is included when it is not the current year, so an event on
     * 8 January 2027 reads "Fri, Jan 8, 2027" and cannot be mistaken for
     * an event that already happened.
     */
    const formattedDate = formatEventDateForDisplay(eventDate);

    /*
     * THE END DATE DISPLAY.
     *
     * An OVERNIGHT event is a SINGLE-NIGHT event. Its `end_date` is the
     * next day only because the party crosses midnight, so printing
     * "Fri, Nov 27 - Sat, Nov 28" tells a visitor there is something on
     * Saturday. There is not.
     *
     * So for an overnight event the end DATE is dropped, and the card
     * shows the day it starts plus the time it runs to:
     *
     *     "Fri, Nov 27"  with  "20:00 - 03:00"
     *
     * A genuine multi-day event keeps its range:
     *
     *     "Fri, Mar 12 - Sun, Mar 14"
     */
    const eventEndDate = event.end_date;
    const rawEndDate = eventEndDate ? normalizeToISODate(eventEndDate) : undefined;
    const isOvernight = event.is_overnight === true;
    const formattedEndDate =
      !isOvernight && eventEndDate && rawEndDate !== rawDate
        ? formatEventDateForDisplay(eventEndDate)
        : undefined;

    // Handle time formatting - support both time and start_time fields
    // Don't default to "Time TBA" - leave it null/empty if no time is set
    const rawTime = event.time || event.start_time || '';
    // Filter out TBA values
    const eventTime = rawTime && !rawTime.toLowerCase().includes('tba') ? rawTime : '';

    // Handle price - support multiple field names and types
    // Priority: event.price (number or numeric string) > event.price_range (string) > event.booking_method
    let numericPrice: number | null = null;

    if (typeof event.price === 'number') {
      numericPrice = event.price;
    } else if (typeof event.price === 'string') {
      // Try to parse string price - handles "20", "70 BHD", "BD 25", etc.
      const priceStr = event.price.toLowerCase();
      // Check for "free" first
      if (priceStr === 'free' || priceStr === 'free entry') {
        numericPrice = 0;
      } else {
        // Extract numeric value from strings like "20", "70 BHD", "BD 25"
        const match = priceStr.match(/(\d+(?:\.\d+)?)/);
        if (match) {
          numericPrice = parseFloat(match[1]);
        }
      }
    }

    const priceString = event.price_range || event.booking_method || '';
    const isSoldOut = event.is_sold_out === true;

    // Determine price display logic:
    // - is_sold_out → "Sold out"
    // - null/undefined price → "Contact for price" (not free!)
    // - price === 0 → "Free" (explicitly free events)
    // - price > 0 → Show the price
    // - price_range string containing "free" → Free
    let displayPrice: string;
    let isFree = false;

    if (isSoldOut) {
      // Event is sold out - show sold out status
      displayPrice = 'Sold out';
      isFree = false;
    } else if (numericPrice === null && !priceString) {
      // No price info at all - show "Contact for price"
      displayPrice = 'Contact for price';
      isFree = false;
    } else if (numericPrice === 0 || priceString.toLowerCase?.() === 'free') {
      // Explicitly free
      displayPrice = 'Free';
      isFree = true;
    } else if (numericPrice !== null && numericPrice > 0) {
      // Has a numeric price
      displayPrice = `BD ${numericPrice}`;
      isFree = false;
    } else if (priceString) {
      // Has a price string (e.g., "From BD 25")
      displayPrice = priceString.includes('BD') ? priceString : `BD ${priceString}`;
      isFree = false;
    } else {
      displayPrice = 'Contact for price';
      isFree = false;
    }

    return {
      id: event.id,
      title: event.title || 'Untitled Event',
      slug: event.slug || event.id,
      description: event.description || '',
      image: event.cover_url || event.image_url || event.featured_image || '/images/event-placeholder.svg',
      coverUrl: event.cover_url || event.image_url || event.featured_image || '/images/event-placeholder.svg',
      category: event.category || 'general',
      categoryColor: getCategoryColor(event.category),
      venue: event.venue_name || event.venue || 'Venue TBA',
      location: event.venue_address || event.location || '',
      date: formattedDate,
      endDate: formattedEndDate, // For multi-day events
      rawDate, // ISO date for filtering
      rawEndDate, // ISO end date for filtering
      // The real INSTANTS. The listing filter is `end_at > now()` and the
      // period chips compare against these.
      //
      // PUBLISHED IN BAHRAIN TIME, NOT UTC.
      //
      // `starts_at` / `end_at` are timestamptz; PostgREST returns them in
      // UTC with a "+00:00" offset. Published into JSON-LD as-is, every
      // startDate and endDate on the site carried "+00:00" - 40 datetimes
      // measured on 2026-12-11. Brief Sec 9 rule 1 requires the +03:00
      // offset, and a consumer reading "+00:00" believes a Bahrain event
      // starts at 09:00 when it starts at 12:00 local.
      //
      // A row whose source states NO time must publish NO time at all.
      // `eventTime` is empty for exactly those rows, and their stored
      // instant was defaulted to midnight by arithmetic, not by a source.
      // Publishing it would present an invented time as real (brief Sec
      // 9 rule 4, Sec 2.16), so those rows publish the DATE only.
      endAt: eventTime ? toBahrainInstant(event.end_at) ?? undefined : undefined,
      startsAt: eventTime ? toBahrainInstant(event.starts_at) ?? undefined : undefined,
      isOvernight,
      time: eventTime,
      price: displayPrice,
      priceNum: numericPrice,
      priceCurrency: event.price_currency || 'BHD',
      isFree,
      isSoldOut,
      isFeatured: event.is_featured || false,
      affiliateUrl: event.affiliate_url || event.booking_url || event.source_url || '',
    };
  });
}

// Fetch Family & Kids attractions for display in the family category
async function getAttractions(): Promise<Attraction[]> {
  const supabase = createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });

  const { data, error } = await supabase
    .from('attractions')
    .select(PUBLIC_ATTRACTION_LISTING_SELECT)
    .eq('is_active', true)
    .order('is_featured', { ascending: false })
    .order('tripadvisor_rating', { ascending: false, nullsFirst: false });

  if (error) {
    console.error('Error fetching attractions:', error);
    return [];
  }

  if (!data || data.length === 0) {
    return [];
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return decodeAttractionRows(data).map((attraction: any) => ({
    id: attraction.id,
    name: attraction.name,
    slug: attraction.slug || attraction.id,
    description: attraction.short_description || attraction.description?.substring(0, 200) || '',
    image: attraction.image_url || '/images/event-placeholder.svg',
    area: attraction.area || 'Bahrain',
    priceFrom: attraction.price_from,
    priceRange: attraction.price_range,
    rating: attraction.tripadvisor_rating || attraction.rating,
    duration: attraction.duration,
    ageRange: attraction.suitable_for?.includes('kids') ? 'Kids' : 'All Ages',
    tags: attraction.tags || [],
    isFeatured: attraction.is_featured || false,
  }));
}

// Fetch international events (non-Bahrain)
async function getInternationalEvents() {
  const supabase = createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });

  /*
   * TODAY IN BAHRAIN, at date granularity - the international listing had
   * the same UTC bug as the local one.
   */
  const today = todayInBahrain();

  /*
   * THE INTERNATIONAL FILTER.
   *
   * It is NOT the same rule as the local listing, because the data is not
   * the same quality.
   *
   * The local listing uses the END date so that a multi-day event which is
   * RUNNING RIGHT NOW is still shown on its second day. The international
   * listing cannot use the end date on its own: the international scraper
   * wrote far-future end dates onto stale rows - "Dinner in the sky Dubai"
   * has start_date 2024-04-01 and end_date 2027-06-30, "Horse Riding
   * Training Course" starts in 2023 - and filtering on the end date alone
   * brought 187 dead listings back onto the page.
   *
   * So the international filter is BOTH:
   *
   *   1. not finished and not a stale listing
   *        (end_date >= today OR start_date >= today)
   *        AND start_date >= (today - 6 months)
   *
   *   2. and the "not started long ago" guard, which is what keeps the
   *      2023-2025 scraper rows out.
   *
   * The six-month window still keeps a series that is running now - "Steak
   * Saturdays at Bull & Bear" started 2026-06-06 and runs to 2027-02-27.
   */
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
  const sixMonthsAgoStr = sixMonthsAgo.toISOString().split('T')[0];

  const intlUpcomingFilter = [
    `end_date.gte.${today}`,
    `start_date.gte.${today}`,
  ].join(',');

  const intlFilter = [
    `and(${intlUpcomingFilter},start_date.gte.${sixMonthsAgoStr})`,
    `and(start_date.gte.${today})`,
  ].join(',');

  const { data, error } = await supabase
    .from('events')
    .select(`
      id, title, slug, description, category, venue_name, date, time,
      start_date, end_date, start_time, featured_image, cover_url,
      affiliate_url, country, city
    `)
    .neq('country', 'Bahrain')
    .eq('status', 'published')
    .eq('is_active', true)
    /*
     * NOT HIDDEN.
     *
     * The detail page filters on `is_hidden = false`
     * (src/app/events/[slug]/page.tsx), so a hidden event linked from this
     * listing is a link to a 404. Measured 2026-12-11: two hidden UAE
     * events - "Enigma - 3 Course Sharing Style Set Menu" and "Liwa Village
     * 2027 in Abu Dhabi" - were linked from /events and both returned 404,
     * which is what failed Gate 06.
     *
     * The Bahrain listing above already filtered on is_hidden; this one
     * did not, so the two sections disagreed about what is visible.
     */
    .eq('is_hidden', false)
    .or(intlFilter)
    /*
     * THE END INSTANT.
     *
     * The date-granular filter above keeps an event whose `start_date` is
     * today even when it finished hours ago. "Arabian Tale at TODA in
     * Dubai" had start_date = 2026-11-28 and end_at = 13:00 Bahrain, and
     * it was on this section at 13:30.
     *
     * The same predicate the local listing uses: end_at > now().
     */
    .gt('end_at', endAtAfterNow())
    .order('start_date', { ascending: true, nullsFirst: false })
    .order('id', { ascending: true });

  if (error || !data) {
    console.error('Error fetching international events:', error);
    return { events: [], eventsByCountry: {}, countries: [] };
  }

  /*
   * The upcoming window is applied in the DATABASE above, so it is not
   * repeated here. The old client-side "last 6 months" filter ran against
   * a UTC-derived date and compared a start date, which is how an
   * international event that had already finished stayed on the page.
   *
   * The rows are decoded here for the same reason as the local listing:
   * this is a direct query, so it does not pass through `lib/db/events`.
   */
  const filteredEvents = decodeEventRows(data).map((e) => ({
    ...e,
    /*
     * A SHORT EXCERPT, NOT THE FULL DESCRIPTION.
     *
     * 343 of the 474 international events carried a description of 60
     * characters or more, and all of it was serialised into the page for
     * every visitor: 190 KB of the payload, for text that the card never
     * renders.
     *
     * The event's own page carries the full description, and the card links
     * straight to it, so nothing is lost - the listing just stops shipping
     * the whole article to show a card.
     */
    description: e.description ? e.description.slice(0, 180) : e.description,
  }));

  // Build events by country
  const eventsByCountry: Record<string, typeof data> = {};
  const uniqueCountries = [...new Set(filteredEvents.map(e => e.country).filter(Boolean))];

  uniqueCountries.forEach(countryName => {
    eventsByCountry[countryName] = filteredEvents.filter(e => e.country === countryName);
  });

  // Build countries with flags
  const COUNTRY_CONFIG: Record<string, { flag: string; code: string }> = {
    'UAE': { flag: '🇦🇪', code: 'uae' },
    'United Arab Emirates': { flag: '🇦🇪', code: 'uae' },
    'Saudi Arabia': { flag: '🇸🇦', code: 'saudi-arabia' },
    'Qatar': { flag: '🇶🇦', code: 'qatar' },
    'Kuwait': { flag: '🇰🇼', code: 'kuwait' },
    'Oman': { flag: '🇴🇲', code: 'oman' },
    'Jordan': { flag: '🇯🇴', code: 'jordan' },
    'Lebanon': { flag: '🇱🇧', code: 'lebanon' },
    'Türkiye': { flag: '🇹🇷', code: 'turkiye' },
    'Turkey': { flag: '🇹🇷', code: 'turkiye' },
    'Egypt': { flag: '🇪🇬', code: 'egypt' },
    'Morocco': { flag: '🇲🇦', code: 'morocco' },
    'UK': { flag: '🇬🇧', code: 'uk' },
    'United Kingdom': { flag: '🇬🇧', code: 'uk' },
    'Germany': { flag: '🇩🇪', code: 'germany' },
    'France': { flag: '🇫🇷', code: 'france' },
    'Spain': { flag: '🇪🇸', code: 'spain' },
    'Italy': { flag: '🇮🇹', code: 'italy' },
    'India': { flag: '🇮🇳', code: 'india' },
  };

  const countries = uniqueCountries.map(countryName => {
    const config = COUNTRY_CONFIG[countryName] || { flag: '🌍', code: countryName.toLowerCase().replace(/\s+/g, '-') };
    return {
      code: config.code,
      name: countryName,
      flag: config.flag,
      fullName: countryName,
    };
  }).sort((a, b) => (eventsByCountry[b.name]?.length || 0) - (eventsByCountry[a.name]?.length || 0));

  return { events: filteredEvents, eventsByCountry, countries };
}

// Server Component - data is fetched BEFORE the page renders
export default async function EventsPage() {
  // Fetch all data on the server - NO loading state needed!
  const [events, attractions, internationalData] = await Promise.all([
    getEvents(),
    getAttractions(),
    getInternationalEvents()
  ]);

  // Transform events for schema - map to format expected by EventListSchema
  //
  // THE START DATE CARRIES THE BAHRAIN OFFSET.
  //
  // This used to pass `event.rawDate` - a BARE CALENDAR DATE ("2026-12-08").
  // EventListSchema publishes `start_date || event.date`, so a bare date
  // reached Google as a date with no time and no offset, and a row whose
  // source states no time published a time nobody said.
  //
  // Now the row's real instant is published, converted to +03:00, and a
  // row with no stated time publishes the DATE ONLY (brief Sec 9 rule 4:
  // omit the field rather than guess it).
  const schemaEvents = events.slice(0, 20).map(event => ({
    title: event.title,
    start_date: event.startsAt ?? event.rawDate,
    venue_name: event.venue,
    affiliate_url: event.affiliateUrl,
    image_url: event.image,
    slug: event.slug,
  }));

  return (
    <>
      <BreadcrumbSchema items={[
        { name: 'Home', url: 'https://www.bahrainnights.com' },
        { name: 'Events', url: 'https://www.bahrainnights.com/events' }
      ]} />
      <EventListSchema
        events={schemaEvents}
        pageTitle="Events in Bahrain"
        pageDescription="Discover concerts, nightlife, comedy, and more events in Bahrain"
        pageUrl="https://www.bahrainnights.com/events"
      />
      {/*
       * THE LOCAL EVENTS AND THE INTERNATIONAL SECTION SHARE ONE BOUNDARY.
       *
       * The international section used to sit OUTSIDE the Suspense
       * boundary, so it rendered into the HTML immediately while the
       * local event grid was still streaming behind the boundary.
       *
       * The measured order in the served HTML:
       *
       *     char   14,171   the international section's markup
       *     char  111,296   the local grid's markup
       *
       * So the browser painted INTERNATIONAL EVENTS FIRST and then
       * swapped in the local ones. That is the flash: opening /events
       * showed the Middle East for a split second, then glitched to
       * Bahrain.
       *
       * Both are now inside the same boundary, so the local grid - the
       * page's actual subject - is the first thing painted, and the
       * international section arrives with it.
       *
       * The ORDER inside the boundary is unchanged, so the finished page
       * looks exactly as it did. This changes WHEN they arrive, not
       * WHAT they are.
       */}
      <Suspense fallback={null}>
        <EventsPageClient initialEvents={events} familyAttractions={attractions} />
        {internationalData.events.length > 0 && (
          <InternationalEventsSection
            events={internationalData.events}
            eventsByCountry={internationalData.eventsByCountry}
            countries={internationalData.countries}
          />
        )}
      </Suspense>
      
      <EventServicesPromo />
      <InternalLinks title="Explore Bahrain" links={dedupeLinks(eventLinks, guideLinks, placeLinks)} />
      <LastVerified />
    </>
  );
}

// Metadata for SEO
export const metadata = {
  title: 'Events in Bahrain — Concerts & Shows',
  description: 'Discover the best events happening in Bahrain, from concerts and shows to parties, family activities and cultural events, updated daily.',
  keywords: ['events in Bahrain', 'Bahrain events', 'events happening in Bahrain', 'Bahrain parties', 'concerts in Bahrain', 'things to do in Bahrain'],
  openGraph: {
    title: 'Events in Bahrain - Concerts, Shows & Happenings',
    description: 'Discover the best events happening in Bahrain. Find concerts, shows, parties, family activities, and cultural events.',
    url: 'https://www.bahrainnights.com/events',
    type: 'website',
  images: [OG_IMAGES.events],
  },
  alternates: {
    canonical: 'https://www.bahrainnights.com/events',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Events in Bahrain — Concerts & Shows',
    description: 'Discover the best events happening in Bahrain. Find concerts, shows, parties, family activities and cultural events.',
  },
};
