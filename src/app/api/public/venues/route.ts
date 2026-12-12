import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/server';
import {
  PUBLIC_VENUE_SELECT,
  stripPublicVenueFieldsFromList,
} from '@/lib/public-venue-fields';
import { DEFAULT_PLACES_COUNTRY, resolvePlacesCountry } from '@/lib/places-country';
import { decodeVenueRows } from '@/lib/entities';

// Get approved venues for public display
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const category = searchParams.get('category');
    const area = searchParams.get('area');
    const search = searchParams.get('search');
    const tags = searchParams.get('tags'); // Comma-separated list of tags
    const sortBy = searchParams.get('sortBy') || 'likes'; // 'likes', 'views', 'newest'
    const limit = parseInt(searchParams.get('limit') || '50');
    const offset = parseInt(searchParams.get('offset') || '0');
    const featured = searchParams.get('featured') === 'true';
    /*
     * THE COUNTRY FILTER.
     *
     * Bahrain is the default: unless the visitor has chosen another
     * country, the listing is Bahrain only. The count of every country is
     * returned alongside the list so the selector can show what is actually
     * available — and a country with no rows can be shown as unavailable
     * rather than leading the visitor to an empty page.
     */
    /*
     * THE COUNTRY IS RESOLVED, NOT TAKEN VERBATIM.
     *
     * The page writes `?country=bahrain` - the slug. If the API compares
     * that raw string to the stored country name, it matches NOTHING and
     * the page renders an empty list. The shared resolver accepts the
     * slug, the display name and any casing, and resolves an unknown
     * value to the default.
     */
    const country = resolvePlacesCountry(searchParams.get('country'));
    const includeCounts = searchParams.get('includeCounts') === 'true';

    const supabase = getAdminClient();

    // Try the full query with the explicit public column list first.
    // If migrations haven't been run, fall back to simpler query.
    //
    // IMPORTANT: neither branch may use `select('*')`. This route is
    // unauthenticated and the `venues` table holds `password_hash`
    // (the bcrypt digest of the venue owner's password), `owner_id`,
    // `registration_ip` and `registration_user_agent`. `select('*')`
    // published all of them to anonymous callers.
    let venues;
    let queryError;
    let useSimpleQuery = false;

    // First attempt: Full query with is_hidden and tags
    try {
      let query = supabase
        .from('venues')
        .select(PUBLIC_VENUE_SELECT)
        .eq('status', 'approved')
        .or('is_hidden.is.null,is_hidden.eq.false')

      // Apply filters
      if (category) {
        query = query.eq('category', category);
      }

      if (area) {
        query = query.eq('area', area);
      }

      /*
       * THE COUNTRY FILTER MUST MATCH THE SHARED RULE.
       *
       * It used to be `query.eq('country', country)`. That is an EXACT
       * SQL equality, and `country = NULL` is never true - so a venue
       * registered without a country was SILENTLY DROPPED from the
       * listing, with no error anywhere.
       *
       * That is not hypothetical. Nebo's Lounge registered with
       * `country = NULL`, was approved, and did not appear on /places
       * for hours while the client stood next to Shareef. The row was in
       * the database the whole time.
       *
       * `venueCountry()` is the shared rule: a row with no country is
       * Bahrain, because this is a Bahrain site and untagged content is
       * local content. The server-side /places page has always used it.
       * The API must use it too, or the two drift again - which is
       * exactly what the module's own docstring warns about.
       *
       * So: the Bahrain filter matches `country = 'Bahrain'` OR
       * `country IS NULL`. Any other country matches exactly.
       */
      if (country) {
        if (country === DEFAULT_PLACES_COUNTRY) {
          query = query.or(`country.eq.${country},country.is.null`);
        } else {
          query = query.eq('country', country);
        }
      }

      if (featured) {
        query = query.eq('is_featured', true);
      }

      // Filter by tags - venues that have ANY of the specified tags
      if (tags) {
        const tagList = tags.split(',').map(t => t.trim().toLowerCase());
        query = query.overlaps('tags', tagList);
      }

      if (search) {
        query = query.or(`name.ilike.%${search}%,description.ilike.%${search}%`);
      }

      // Apply sorting
      switch (sortBy) {
        case 'likes':
          query = query.order('like_count', { ascending: false });
          break;
        case 'views':
          query = query.order('view_count', { ascending: false });
          break;
        case 'newest':
          query = query.order('created_at', { ascending: false });
          break;
        case 'name':
          query = query.order('name', { ascending: true });
          break;
        default:
          query = query.order('like_count', { ascending: false });
      }

      // Apply pagination
      query = query.range(offset, offset + limit - 1);

      const result = await query;

      if (result.error) {
        // Check if error is due to missing column
        if (result.error.code === '42703' || result.error.message?.includes('does not exist')) {
          console.warn('Some columns may not exist, falling back to simple query:', result.error.message);
          useSimpleQuery = true;
        } else {
          queryError = result.error;
        }
      } else {
        venues = result.data;
      }
    } catch (err) {
      console.warn('Error in full query, trying simple query:', err);
      useSimpleQuery = true;
    }

    // Fallback: Simple query without is_hidden and tags columns
    if (useSimpleQuery) {
      // Fallback still uses the explicit public column list — a fallback that
      // falls back to `select('*')` re-opens the leak it was meant to avoid.
      let query = supabase
        .from('venues')
        .select(PUBLIC_VENUE_SELECT)
        .eq('status', 'approved');

      // Apply basic filters (no is_hidden, no tags)
      if (category) {
        query = query.eq('category', category);
      }

      if (area) {
        query = query.eq('area', area);
      }

      if (featured) {
        query = query.eq('is_featured', true);
      }

      if (search) {
        query = query.or(`name.ilike.%${search}%,description.ilike.%${search}%`);
      }

      // Apply sorting
      switch (sortBy) {
        case 'likes':
          query = query.order('like_count', { ascending: false });
          break;
        case 'views':
          query = query.order('view_count', { ascending: false });
          break;
        case 'newest':
          query = query.order('created_at', { ascending: false });
          break;
        case 'name':
          query = query.order('name', { ascending: true });
          break;
        default:
          query = query.order('like_count', { ascending: false });
      }

      // Apply pagination
      query = query.range(offset, offset + limit - 1);

      const result = await query;

      if (result.error) {
        queryError = result.error;
      } else {
        venues = result.data;
      }
    }

    if (queryError) {
      console.error('Error fetching venues:', queryError);
      return NextResponse.json(
        { error: 'Failed to fetch venues' },
        { status: 500 }
      );
    }

    // Get total count for pagination
    const { count } = await supabase
      .from('venues')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'approved');

    /*
     * THE COUNTRY COUNTS.
     *
     * The Places country selector needs to know what is actually available
     * before it offers a country. A country with no rows is shown as
     * unavailable rather than leading the visitor to an empty page.
     */
    let countryCounts: Record<string, number> | undefined;
    if (includeCounts) {
      const { data: byCountry } = await supabase
        .from('venues')
        .select('country')
        .eq('status', 'approved')
        .or('is_hidden.is.null,is_hidden.eq.false')
      const rows = (byCountry || []) as unknown as { country: string | null }[];
      countryCounts = {};
      for (const v of rows) {
        const c = String(v.country || 'Bahrain');
        countryCounts[c] = (countryCounts[c] || 0) + 1;
      }
    }

    return NextResponse.json({
      // Decoded here so the description reads the same way on every public
      // surface that returns a venue.
      //
      // AND THE VISITOR STATISTICS ARE STRIPPED. `view_count` is a
      // venue's visitor statistics, and the standing rule is that
      // venue partners are not shown them. The column is still
      // SELECTED - the route needs it to sort by, and the admin has
      // its own select - but it does not leave in the response.
      venues: stripPublicVenueFieldsFromList(
        decodeVenueRows(venues || []) as unknown as Array<
          Record<string, unknown>
        >
      ),
      total: count || 0,
      ...(countryCounts ? { countryCounts } : {}),
      limit,
      offset,
    }, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (error) {
    console.error('Error in venues API:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
