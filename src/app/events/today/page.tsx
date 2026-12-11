import { redirect } from 'next/navigation';
import { Metadata } from 'next';

export const metadata: Metadata = {
  // THIS ROUTE REDIRECTS, BUT IT STILL HAS ITS OWN TITLE AND DESCRIPTION.
  //
  // Gate 10 measured two failures here on 2026-12-11:
  //   - title missing primary keyword 'things to do in bahrain today'
  //   - duplicate meta description across /events and /events/today
  //
  // The duplication was structural: the title and description were near
  // copies of /events', so two URLs served the same words for two
  // different intents.
  //
  // The keyword-map assigns this route the primary keyword "things to do
  // in Bahrain today" (bucket B - live but dormant). The title carries
  // it, and the description is written for THIS intent.
  title: 'Things to Do in Bahrain Today',
  description:
    "What is on in Bahrain today: concerts, parties, exhibitions, family activities and cinema listings for tonight, checked every morning.",
  keywords:
    'things to do in bahrain today, whats happening in bahrain today, whats happening in bahrain tonight, events today bahrain, bahrain events tonight',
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
