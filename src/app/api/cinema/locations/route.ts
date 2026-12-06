import { NextResponse } from 'next/server';
import { BAHRAIN_CINEMAS } from '@/lib/cinema/booking-links';

/**
 * The cinema list lives in ONE place: src/lib/cinema/booking-links.ts.
 *
 * This route used to keep its own copy of the four cinemas, with its own
 * `logo` fields pointing at '/images/cinemas/cineco.png' and its three
 * siblings. None of those files exist in /public — every one of them 404s.
 * The copy was carrying a promise nobody kept, and it was the THIRD copy
 * of the same data (see the header of src/lib/cinema/booking-links.ts).
 *
 * THE RESPONSE SHAPE IS UNCHANGED. Every key this route has always
 * returned is still returned, with the same meaning:
 *
 *   id, name, logo, locations, bookingUrl, color, borderColor,
 *   hoverColor, description
 *
 * `logo` is now an EMPTY STRING rather than a path to a file that does not
 * exist. The field is kept so that no consumer of this public JSON breaks,
 * but it no longer advertises a broken image: a consumer that renders it
 * gets nothing to render, which is true, instead of a 404, which was not.
 */
const DESCRIPTIONS: Record<string, string> = {
  cineco: "Bahrain's leading cinema chain with multiple locations across the kingdom.",
  vox: 'Premium cinema experience with IMAX and 4DX screens.',
  cinepolis: 'International cinema chain with luxury seating and dining options.',
  mukta: 'Bollywood and Indian cinema specialist with mainstream Hollywood titles.',
};

export async function GET() {
  const cinemas = BAHRAIN_CINEMAS.map((cinema) => ({
    id: cinema.id,
    name: cinema.name,
    // There is no logo file for any of these cinemas. See the note above.
    logo: '',
    locations: cinema.locations,
    bookingUrl: cinema.homepage,
    color: cinema.color,
    borderColor: cinema.borderColor,
    hoverColor: cinema.hoverColor,
    description: DESCRIPTIONS[cinema.id] ?? '',
  }));

  return NextResponse.json({
    success: true,
    cinemas,
    total: cinemas.length,
  }, {
    headers: {
      'Cache-Control': 'public, max-age=86400, stale-while-revalidate=43200',
    },
  });
}
