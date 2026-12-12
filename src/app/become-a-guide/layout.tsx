import { OG_IMAGE } from '@/lib/og';
import { Metadata } from 'next';

export const metadata: Metadata = {
  // `absolute` because the title already ends with "on Bahrain Nights" and
  // the layout template appends "| Bahrain Nights" again.
  title: {
    absolute: 'Become a Guide on Bahrain Nights',
  },
  description: 'Join BahrainNights as a local guide. Share your expertise about Bahrain\'s best restaurants, nightlife, events, and hidden gems with our growing community.',
  alternates: {
    canonical: 'https://www.bahrainnights.com/become-a-guide',
  },
  openGraph: {
    title: 'Become a Guide on Bahrain Nights',
    description: 'Join BahrainNights as a local guide. Share your expertise about Bahrain\'s best spots.',
    type: 'website',
    locale: 'en_BH',
    url: 'https://www.bahrainnights.com/become-a-guide',
  images: [OG_IMAGE],
  },
};

export default function BecomeGuideLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
