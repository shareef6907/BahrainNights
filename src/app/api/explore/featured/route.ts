import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { decodeHtmlEntities } from '@/lib/entities';

// Category mapping for explore page
const exploreCategoryMapping: Record<string, string[]> = {
  hotels: ['hotel', 'resort', 'staycation'],
  spas: ['spa', 'wellness', 'massage', 'gym', 'salon', 'spa & wellness', 'fitness center'],
  shopping: ['shopping', 'market', 'mall', 'retail', 'shopping mall', 'mall outlet'],
  tours: ['tour', 'experience', 'adventure'],
  kids: ['kids', 'family', 'entertainment', 'waterpark', 'entertainment venue'],
  community: ['community', 'charity', 'volunteer', 'cultural center'],
};

// Get explore category for a venue
function getExploreCategory(venueCategory: string): string | null {
  for (const [exploreCategory, venueCategories] of Object.entries(exploreCategoryMapping)) {
    if (venueCategories.includes(venueCategory.toLowerCase())) {
      return exploreCategory;
    }
  }
  return null;
}

// Get all featured venues for explore page (public endpoint)
export async function GET() {
  try {
    // Get all featured and approved venues
    const { data: venues, error } = await supabaseAdmin
      .from('venues')
      .select('id, name, slug, category, area, logo_url, cover_image_url, like_count, description')
      .eq('status', 'approved')
      .eq('is_featured', true)
      .order('like_count', { ascending: false });

    if (error) {
      console.error('Error fetching featured venues:', error);
      return NextResponse.json({ error: 'Failed to fetch featured venues' }, { status: 500 });
    }

    // Return both the grouped venues and a flat list
    //
    // The venue description is decoded here for the same reason as every
    // other public read path: the stored text can carry HTML entities as
    // literal characters. There are no dirty venue rows today, but this is
    // a PUBLIC endpoint and the description is rendered as a text node —
    // a dirty row would show "&rsquo;" to the reader.
    const decodedVenues = (venues || []).map((venue) => ({
      ...venue,
      description: decodeHtmlEntities(venue.description),
    }));

    // Group venues by explore category
    const featuredByCategory: Record<string, typeof venues> = {
      hotels: [],
      spas: [],
      shopping: [],
      tours: [],
      kids: [],
      community: [],
    };

    for (const venue of decodedVenues) {
      const exploreCategory = getExploreCategory(venue.category);
      if (exploreCategory && featuredByCategory[exploreCategory]) {
        featuredByCategory[exploreCategory].push(venue);
      }
    }

    // Return both the grouped venues and a flat list
    return NextResponse.json({
      byCategory: featuredByCategory,
      all: decodedVenues,
    });
  } catch (error) {
    console.error('Error in explore featured API:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
