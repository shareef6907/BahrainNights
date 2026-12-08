import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { sortEventsWithFeatured } from '@/lib/utils/eventSorting';
import { filterByDates, recencyWindowDates } from '@/lib/events/recency-filter';
import { PUBLIC_EVENT_SELECT } from '@/lib/public-fields';
import { todayInBahrain } from '@/lib/utils/date';
import { decodeEventRows } from '@/lib/entities';

export const dynamic = 'force-dynamic';

/**
 * Public API to get published events
 * Only returns events with status='published' and future dates
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category');
    const search = searchParams.get('search');
    const filter = searchParams.get('filter'); // today, weekend, week, month
    const featured = searchParams.get('featured');
    const limit = parseInt(searchParams.get('limit') || '50');

    /*
     * TODAY IN BAHRAIN, at date granularity.
     *
     * The old code did `new Date(); setHours(0,0,0,0)` and then
     * `.toISOString().split('T')[0]` - that is the UTC midnight, which is
     * THREE HOURS BEHIND Bahrain's midnight. Between 00:00 and 03:00
     * Bahrain time the API considered yesterday to be "today", and an event
     * happening tonight was dropped.
     */
    const todayStr = todayInBahrain();

    /*
     * The UPCOMING filter, in the DATABASE.
     *
     * An event is upcoming when COALESCE(end_date, start_date, date) >= today.
     * The END date is used so a multi-day event that is RUNNING RIGHT NOW is
     * still returned on its second day. Filtering in the browser instead
     * still ships the finished rows to every caller and still counts them.
     */
    /*
     * An event is upcoming when `end_at > now()`.
     *
     * A DATE CANNOT EXPRESS "ENDED AT 03:00". Only a timestamp can, and
     * `now()` is the server's clock, so a visitor in another time zone
     * sees the same list.
     */
    const nowIso = new Date().toISOString();

    // Try to fetch events - handle case where table might not exist or have different schema
    // Only show Bahrain events in this API (international events have separate page)
    //
    // SECURITY: the column list is explicit. `select('*')` on `events` also
    // pulled `contact_name`, `contact_email` and `contact_phone` — the
    // submitter's personal contact details, captured from the "submit an
    // event" form and stored for legal records. Those must never be
    // published to anonymous callers.
    let query = supabaseAdmin
      .from('events')
      .select(PUBLIC_EVENT_SELECT as any)
      .eq('status', 'published')
      .eq('is_hidden', false)
      .eq('country', 'Bahrain')
      .gt('end_at', nowIso)
      .order('start_date', { ascending: true, nullsFirst: false })
      .order('id', { ascending: true })
      .limit(limit);

    // Filter by category
    if (category && category !== 'all') {
      query = query.eq('category', category);
    }

    // Search by title or venue name
    if (search) {
      query = query.or(`title.ilike.%${search}%,venue_name.ilike.%${search}%`);
    }

    // Filter featured events
    if (featured === 'true') {
      query = query.eq('is_featured', true);
    }

    const { data: events, error } = await query;

    if (error) {
      console.error('Events fetch error:', error);
      // Return empty array instead of error for better UX
      return NextResponse.json({
        events: [],
        total: 0,
        error: error.message,
      });
    }

    /*
     * The UPCOMING window is applied in the DATABASE (see the query above),
     * so it is not repeated here. Repeating it client-side was what made the
     * comparison UTC-based and dropped today's evening events for three
     * hours a day.
     *
     * The rows are DECODED here, at the API boundary, so that every consumer
     * of this endpoint receives text rather than `&rsquo;`.
     */
    let filteredEvents = decodeEventRows(events || []);

    /*
     * THE PERIOD FILTER (today / weekend / week / month).
     *
     * It used to compare the event's START date to the requested day,
     * which had two problems:
     *
     *   1. A weekly venue night stored as one row spanning months would
     *      match EVERY day in its range, so it rendered on /today and
     *      /this-weekend every single day, forever.
     *
     *   2. 'week' and 'month' had no lower bound, so they matched every
     *      event that had EVER started, including the ones in 2025.
     *
     * The filter now works on the DATES the page covers, and each event
     * is asked whether it actually happens on one of them. See
     * src/lib/events/recency-filter.ts.
     *
     * The hard rule lives there: an event whose range is over 14 days
     * may not render on a recency page until a human has confirmed it.
     */
    if (filter && filter !== 'all') {
      const now = new Date();
      const dates = recencyWindowDates(filter, now);
      filteredEvents = filterByDates(filteredEvents as any[], dates);
    }

    // Transform events for frontend
    const transformedEvents = filteredEvents.map((event: any) => {
      const eventDateRaw = event.date || event.start_date;
      return {
        id: event.id,
        title: event.title || 'Untitled Event',
        slug: event.slug || event.id,
        description: event.description || '',
        image: event.cover_url || event.image_url || event.featured_image || 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=800&h=500&fit=crop',
        category: event.category || 'other',
        categoryColor: getCategoryColor(event.category),
        venue: event.venue_name || 'Venue TBD',
        location: event.venue_address || event.venue_name || 'Bahrain',
        date: formatDate(eventDateRaw),
        rawDate: normalizeToISODate(eventDateRaw), // ISO format for filtering
        time: (event.time || event.start_time || '').toLowerCase().includes('tba') ? '' : (event.time || event.start_time || ''),
        // The audit trail: the source's OWN time text, verbatim, plus the
        // parsed values beside it. A stored time with an empty
        // `raw_time_text` is a fabricated time — and the site-health check
        // asserts exactly that.
        raw_time_text: event.raw_time_text ?? null,
        raw_date_text: event.raw_date_text ?? null,
        start_time: event.start_time ?? null,
        end_time: event.end_time ?? null,
        source_name: event.source_name ?? null,
        start_date: event.start_date ?? null,
        price: formatPrice(event.price, event.booking_method),
        isFree: !event.price || event.price === 'Free' || event.price.toLowerCase() === 'free',
        isFeatured: event.is_featured || false,
        is_featured: event.is_featured || false,
        viewCount: event.views || event.view_count || 0,
      };
    });

    // Sort events: Featured first (alphabetically), then non-featured by date
    const sortedEvents = sortEventsWithFeatured(transformedEvents, todayStr);

    // Cache public event data for 5 minutes
    return NextResponse.json({
      events: sortedEvents,
      total: sortedEvents.length,
    }, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (error) {
    console.error('Events API error:', error);
    // Return empty array on any error
    return NextResponse.json({
      events: [],
      total: 0,
      error: 'Server error',
    });
  }
}

// Helper: Get category color
function getCategoryColor(category: string | null): string {
  if (!category) return 'bg-gray-500';
  const colors: Record<string, string> = {
    dining: 'bg-orange-500',
    family: 'bg-green-500',
    arts: 'bg-pink-500',
    music: 'bg-purple-500',
    cinema: 'bg-red-500',
    sports: 'bg-blue-500',
    shopping: 'bg-yellow-500',
    business: 'bg-slate-500',
    wellness: 'bg-teal-500',
    special: 'bg-amber-500',
    tours: 'bg-cyan-500',
    community: 'bg-indigo-500',
    other: 'bg-gray-500',
    concerts: 'bg-purple-500',
    nightlife: 'bg-indigo-500',
    cultural: 'bg-pink-500',
  };
  return colors[category.toLowerCase()] || 'bg-gray-500';
}

/*
 * Format the event date for the API payload.
 *
 * The YEAR is included when it is not the current year, so an event on
 * 8 January 2027 reads "Jan 8, 2027" and cannot be mistaken for an event
 * that already happened.
 */
function formatDate(dateStr: string | null): string {
  if (!dateStr) return 'TBD';
  try {
    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) return 'TBD';
    const thisYear = new Date().getFullYear();
    const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
    if (date.getFullYear() !== thisYear) options.year = 'numeric';
    return date.toLocaleDateString('en-US', options);
  } catch {
    return 'TBD';
  }
}

// Helper: Format price
function formatPrice(priceType: string | null, bookingMethod: string | null): string {
  if (!priceType && !bookingMethod) return 'See Details';
  if (priceType === 'free' || priceType === 'Free') {
    return 'Free Entry';
  }
  if (bookingMethod) {
    const priceMatch = bookingMethod.match(/BD\s*\d+/i);
    if (priceMatch) {
      return bookingMethod.includes('From') ? bookingMethod : `BD ${priceMatch[0].replace(/BD\s*/i, '')}`;
    }
    return bookingMethod;
  }
  if (priceType) {
    return priceType;
  }
  return 'See Details';
}

// Helper: Normalize date to ISO format (YYYY-MM-DD)
function normalizeToISODate(dateStr: string | null): string {
  if (!dateStr) return '';

  // If already in ISO format (YYYY-MM-DD), return as-is
  if (/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    return dateStr.split('T')[0]; // Strip time if present
  }

  // Try to parse various formats
  try {
    const date = new Date(dateStr);
    if (!isNaN(date.getTime())) {
      // If the year is missing/wrong (e.g., "Dec 29" parsed as 2001), use current/next year
      const year = date.getFullYear();
      const currentYear = new Date().getFullYear();

      if (year < currentYear - 1) {
        // Date was parsed with wrong year, assume current or next year
        const month = date.getMonth();
        const day = date.getDate();
        const currentMonth = new Date().getMonth();

        // If the month is before current month, assume next year
        const targetYear = month < currentMonth ? currentYear + 1 : currentYear;
        const correctedDate = new Date(targetYear, month, day);
        return correctedDate.toISOString().split('T')[0];
      }

      return date.toISOString().split('T')[0];
    }
  } catch {
    // Fall through
  }

  return ''; // Return empty if we can't parse
}
