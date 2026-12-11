import { getAdminClient } from '@/lib/supabase/server';
import { ADMIN_VENUE_SELECT, PUBLIC_VENUE_SELECT } from '@/lib/public-venue-fields';
import { DEFAULT_PLACES_COUNTRY } from '@/lib/places-country';
import type { Venue, VenueInsert, VenueUpdate, VenueWithEvents } from '@/types/database';
import { decodeVenueRow, decodeVenueRows } from '@/lib/entities';

export interface VenueFilters {
  status?: Venue['status'] | 'all';
  category?: string;
  area?: string;
  featured?: boolean;
  search?: string;
  limit?: number;
  offset?: number;
}

// Get all venues with optional filters
//
// NOTE: this is the ADMIN list. It selects every column EXCEPT
// `password_hash` — see `ADMIN_VENUE_SELECT` for why. It is only called from
// `/api/admin/venues`, which requires an admin session. Do not call it from a
// public code path — use `getApprovedVenues` / `getVenueBySlug` instead.
export async function getVenues(filters: VenueFilters = {}): Promise<Venue[]> {
  const supabase = getAdminClient();

  let query = supabase
    .from('venues')
    .select(ADMIN_VENUE_SELECT)
    .order('created_at', { ascending: false });

  // Apply filters
  if (filters.status && filters.status !== 'all') {
    query = query.eq('status', filters.status);
  }

  if (filters.category) {
    query = query.eq('category', filters.category);
  }

  if (filters.area) {
    query = query.eq('area', filters.area);
  }

  if (filters.featured !== undefined) {
    query = query.eq('is_featured', filters.featured);
  }

  if (filters.search) {
    query = query.or(`name.ilike.%${filters.search}%,description.ilike.%${filters.search}%`);
  }

  if (filters.limit) {
    query = query.limit(filters.limit);
  }

  if (filters.offset) {
    query = query.range(filters.offset, filters.offset + (filters.limit || 10) - 1);
  }

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching venues:', error);
    throw new Error(`Failed to fetch venues: ${error.message || error.code || JSON.stringify(error)}`);
  }

  return decodeVenueRows(data || []) as Venue[];
}

// Get approved venues only (for public pages)
// Excludes hidden venues from public display
// Sorted by membership tier: gold > premium > founding_partner > free
//
// SECURITY: this feeds PUBLIC pages, and the rows are passed straight into
// client components (`PlaceDetailPageContent`), so Next.js serialises the
// whole object into the RSC payload that ships in the HTML response.
//
// `select('*')` therefore published, to every anonymous visitor of every
// venue detail page:
//   - `password_hash` — the bcrypt digest of the venue owner's password
//   - `cr_number`     — the venue's Bahrain Commercial Registration number
//   - `registration_ip` / `registration_user_agent` — the registrant's IP
//   - `owner_id`, `terms_accepted`, `reviewed_by`, `membership_notes`, ...
//
// The `public/venues` API had this fixed in #72, but the RSC path did not,
// so the leak survived the API fix. This now selects the explicit public
// column list. Never revert this to `select('*')`.
export async function getApprovedVenues(filters: Omit<VenueFilters, 'status'> = {}): Promise<Venue[]> {
  const supabase = getAdminClient();

  // Note: Supabase doesn't support CASE in ORDER BY directly, so we fetch and sort in JS
  let query = supabase
    .from('venues')
    .select(PUBLIC_VENUE_SELECT)
    .eq('status', 'approved')
    .or('is_hidden.is.null,is_hidden.eq.false')

  if (filters.category) {
    query = query.eq('category', filters.category);
  }

  if (filters.area) {
    query = query.eq('area', filters.area);
  }

  if (filters.featured !== undefined) {
    query = query.eq('is_featured', filters.featured);
  }

  if (filters.search) {
    query = query.or(`name.ilike.%${filters.search}%,description.ilike.%${filters.search}%`);
  }

  if (filters.limit) {
    query = query.limit(filters.limit);
  }

  if (filters.offset) {
    query = query.range(filters.offset, filters.offset + (filters.limit || 10) - 1);
  }

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching approved venues:', error);
    throw new Error(`Failed to fetch venues: ${error.message || error.code || JSON.stringify(error)}`);
  }

  // Sort by membership tier: gold (1) > premium (2) > founding_partner (3) > free (4)
  // Within each tier, sort by like_count DESC
  const tierOrder: Record<string, number> = {
    gold: 1,
    premium: 2,
    founding_partner: 3,
    free: 4,
  };

  const venues = decodeVenueRows(data || []) as Venue[];
  venues.sort((a, b) => {
    const tierA = tierOrder[a.membership_tier || 'free'] || 5;
    const tierB = tierOrder[b.membership_tier || 'free'] || 5;
    
    if (tierA !== tierB) {
      return tierA - tierB;
    }
    
    // Same tier, sort by like_count DESC
    return (b.like_count || 0) - (a.like_count || 0);
  });

  return venues;
}

// Get pending venues (for admin)
export async function getPendingVenues(): Promise<Venue[]> {
  return getVenues({ status: 'pending' });
}

// Get venue by slug (PUBLIC page path)
//
// SECURITY: the result is passed into a client component on the public venue
// detail pages, so it is serialised into the RSC payload in the HTML. This
// must never select the full row — see the note on `getApprovedVenues`.
export async function getVenueBySlug(slug: string): Promise<Venue | null> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from('venues')
    .select(PUBLIC_VENUE_SELECT)
    .eq('slug', slug)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null; // Not found
    }
    console.error('Error fetching venue by slug:', error);
    throw new Error('Failed to fetch venue');
  }

  return decodeVenueRow(data) as Venue;
}

// Get venue by ID
//
// Admin-scoped. Excludes `password_hash` (see `ADMIN_VENUE_SELECT`).
export async function getVenueById(id: string): Promise<Venue | null> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from('venues')
    .select(ADMIN_VENUE_SELECT)
    .eq('id', id)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    console.error('Error fetching venue by ID:', error);
    throw new Error('Failed to fetch venue');
  }

  return decodeVenueRow(data) as Venue;
}

// Get venue by owner ID
//
// Server-side only (auth flows). Excludes `password_hash`
// (see `ADMIN_VENUE_SELECT`) so a credential digest never sits in a session
// object or an auth response.
export async function getVenueByOwnerId(ownerId: string): Promise<Venue | null> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from('venues')
    .select(ADMIN_VENUE_SELECT)
    .eq('owner_id', ownerId)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    console.error('Error fetching venue by owner:', error);
    throw new Error('Failed to fetch venue');
  }

  return decodeVenueRow(data) as Venue;
}

// Get venue with events
//
// SECURITY: same RSC-serialisation concern as `getVenueBySlug`. The `events`
// relation is selected explicitly so a future column added to `events` is
// not published by default.
export async function getVenueWithEvents(slug: string): Promise<VenueWithEvents | null> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from('venues')
    .select(`
      ${PUBLIC_VENUE_SELECT},
      events (
        id,
        title,
        slug,
        date,
        time,
        cover_url,
        image_url,
        featured_image,
        category
      )
    `)
    .eq('slug', slug)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    console.error('Error fetching venue with events:', error);
    throw new Error('Failed to fetch venue');
  }

  return decodeVenueRow(data) as VenueWithEvents;
}

// Create venue
export async function createVenue(venue: VenueInsert): Promise<Venue> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from('venues')
    .insert(venue as any)
    .select()
    .single();

  if (error) {
    console.error('Error creating venue:', error);
    throw new Error('Failed to create venue');
  }

  return decodeVenueRow(data) as Venue;
}

// Update venue
export async function updateVenue(id: string, updates: VenueUpdate): Promise<Venue> {
  const supabase = getAdminClient();

  const { data, error } = await (supabase as any)
    .from('venues')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    console.error('Error updating venue:', error);
    throw new Error('Failed to update venue');
  }

  return decodeVenueRow(data) as Venue;
}

// Delete venue
export async function deleteVenue(id: string): Promise<void> {
  const supabase = getAdminClient();

  const { error } = await supabase
    .from('venues')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('Error deleting venue:', error);
    throw new Error('Failed to delete venue');
  }
}

// Approve venue
export async function approveVenue(id: string): Promise<Venue> {
  /*
   * APPROVAL IS THE LAST CHANCE TO COMPLETE THE ROW.
   *
   * A venue with no country is dropped from the public listing, because
   * the listing filters on `country = 'Bahrain'` and `country = NULL` is
   * never true. So a row that reaches approval without a country is
   * approved into invisibility.
   *
   * Nebo's Lounge was approved this way and did not appear on /places.
   *
   * So approval sets the country on a row that has none. It is the
   * point where a human has confirmed the venue is real and belongs
   * here. A row that already has a country is left alone - it may be a
   * UAE or Saudi venue, and this site lists those too.
   */
  const existing = await getVenueById(id);
  const updates: VenueUpdate = {
    status: 'approved',
    approved_at: new Date().toISOString(),
    rejection_reason: null,
  };

  if (existing && !String(existing.country || '').trim()) {
    updates.country = DEFAULT_PLACES_COUNTRY;
  }

  return updateVenue(id, updates);
}

// Reject venue
export async function rejectVenue(id: string, reason: string): Promise<Venue> {
  return updateVenue(id, {
    status: 'rejected',
    rejection_reason: reason,
  });
}

// Suspend venue
export async function suspendVenue(id: string): Promise<Venue> {
  return updateVenue(id, {
    status: 'suspended',
  });
}

// Increment view count
export async function incrementVenueViews(id: string): Promise<void> {
  const supabase = getAdminClient();

  const { error } = await (supabase.rpc as any)('increment_venue_views', { venue_id: id });

  if (error) {
    // Fallback to manual increment
    const venue = await getVenueById(id);
    if (venue) {
      await updateVenue(id, { view_count: venue.view_count + 1 });
    }
  }
}

// Get venue categories
export async function getVenueCategories(): Promise<string[]> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from('venues')
    .select('category')
    .eq('status', 'approved');

  if (error) {
    console.error('Error fetching categories:', error);
    return [];
  }

  const venues = (data || []) as { category: string }[];
  const categories = [...new Set(venues.map(v => v.category))];
  return categories;
}

// Get venue areas
export async function getVenueAreas(): Promise<string[]> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from('venues')
    .select('area')
    .eq('status', 'approved');

  if (error) {
    console.error('Error fetching areas:', error);
    return [];
  }

  const venues = (data || []) as { area: string }[];
  const areas = [...new Set(venues.map(v => v.area))];
  return areas;
}

// Count venues by status
export async function countVenuesByStatus(): Promise<Record<string, number>> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from('venues')
    .select('status');

  if (error) {
    console.error('Error counting venues:', error);
    throw new Error(`Failed to count venues: ${error.message || error.code || JSON.stringify(error)}`);
  }

  const venues = (data || []) as { status: string }[];
  const counts: Record<string, number> = {
    total: venues.length,
    pending: 0,
    approved: 0,
    rejected: 0,
    suspended: 0,
  };

  venues.forEach(v => {
    counts[v.status] = (counts[v.status] || 0) + 1;
  });

  return counts;
}

// Get upcoming events for a venue
export async function getVenueEvents(venueName: string): Promise<{
  id: string;
  title: string;
  slug: string;
  date: string;
  time: string;
  image: string;
  category: string;
}[]> {
  const supabase = getAdminClient();
  const today = new Date().toISOString().split('T')[0];

  const { data, error } = await supabase
    .from('events')
    .select('id, title, slug, date, time, cover_url, image_url, featured_image, category')
    .eq('status', 'published')
    .ilike('venue_name', `%${venueName}%`)
    .or(`date.gte.${today},start_date.gte.${today}`)
    .order('date', { ascending: true })
    .limit(6);

  if (error) {
    console.error('Error fetching venue events:', error);
    return [];
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data || []).map((event: any) => ({
    id: event.id,
    title: event.title,
    slug: event.slug,
    date: event.date ? new Date(event.date).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }) : 'Date TBA',
    time: event.time || '',
    image: event.cover_url || event.image_url || event.featured_image || '/images/event-placeholder.svg',
    category: event.category || 'general',
  }));
}

// Get active reels for a venue
export async function getVenueReels(venueId: string): Promise<{
  id: string;
  venue_id: string;
  instagram_url: string;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}[]> {
  const supabase = getAdminClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase
    .from('venue_reels') as any)
    .select('id, venue_id, instagram_url, display_order, is_active, created_at, updated_at')
    .eq('venue_id', venueId)
    .eq('is_active', true)
    .order('display_order', { ascending: true });

  if (error) {
    console.error('Error fetching venue reels:', error);
    return [];
  }

  return data || [];
}

// Get active offers for a venue
export async function getVenueOffers(venueId: string): Promise<{
  id: string;
  title: string;
  day: string;
  description: string;
  validUntil?: string;
  type?: 'ladies-night' | 'happy-hour' | 'brunch' | 'special';
}[]> {
  const supabase = getAdminClient();
  const today = new Date().toISOString().split('T')[0];

  const { data, error } = await supabase
    .from('offers')
    .select('id, title, description, offer_type, days_available, valid_until, is_ongoing')
    .eq('venue_id', venueId)
    .eq('status', 'active')
    .or(`is_ongoing.eq.true,valid_until.gte.${today}`)
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) {
    console.error('Error fetching venue offers:', error);
    return [];
  }

  // Map offer_type to PlaceOffer type
  const typeMap: Record<string, 'ladies-night' | 'happy-hour' | 'brunch' | 'special'> = {
    'ladies-night': 'ladies-night',
    'happy-hour': 'happy-hour',
    'brunch': 'brunch',
    'special-deal': 'special',
    'buy1get1': 'special',
    'buffet': 'special',
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data || []).map((offer: any) => ({
    id: offer.id,
    title: offer.title,
    description: offer.description || '',
    day: Array.isArray(offer.days_available) && offer.days_available.length > 0
      ? offer.days_available.join(', ')
      : 'Daily',
    validUntil: offer.is_ongoing
      ? undefined
      : offer.valid_until
        ? new Date(offer.valid_until).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
        : undefined,
    type: typeMap[offer.offer_type] || 'special',
  }));
}
