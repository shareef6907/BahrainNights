import { redirect } from 'next/navigation';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Events Happening Today in Bahrain',
  description: 'Discover what events are happening today in Bahrain. Find concerts, parties, exhibitions, family activities, and more happening right now.',
  keywords: 'events today bahrain, whats on today bahrain, today events manama, bahrain events tonight',
  alternates: {
    // The canonical points at the DESTINATION, not at this route.
    //
    // This route never renders: it redirects. A self-referential canonical on
    // a URL that answers 307 is a canonical pointing at a redirect, which is
    // a weaker signal than pointing at the URL that actually serves 200 --
    // and the destination's own canonical is /events (the `time=today` filter
    // is a client-side view of that page, not a separate document).
    canonical: '/events',
  },
};

export default function EventsTodayPage() {
  // Redirect to events page with today filter
  redirect('/events?time=today');
}
