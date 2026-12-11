import type { Metadata } from 'next';
import LastVerified from '@/lib/seo/last-verified';

// The calendar page itself is a client component, so it cannot export metadata.
// This server layout carries the canonical + robots directives for the route.
export const metadata: Metadata = {
  // "Bahrain Events Calendar" is the primary keyword this page owns
  // (keyword-map.json), and the rendered title adds the root template's
  // " | Bahrain Nights". Measured 2026-12-11: the previous title did not
  // contain the keyword.
  title: 'Bahrain Events Calendar',
  description:
    'Browse the Bahrain events calendar and see what is on today, this week and this month, from concerts and exhibitions to parties.',
  alternates: {
    canonical: '/events/calendar',
  },
};

export default function EventsCalendarLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      {children}
      <LastVerified />
    </>
  );
}
