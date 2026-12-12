import { OG_IMAGE } from '@/lib/og';
import { Metadata } from 'next';

export const metadata: Metadata = {
  // `absolute` because the title already ends with "on Bahrain Nights" and
  // the layout template appends "| Bahrain Nights" again.
  title: {
    absolute: 'List Your Event on Bahrain Nights',
  },
  description: 'Promote your event on BahrainNights. Reach thousands of people looking for events and things to do in Bahrain. Free and premium listings available.',
  alternates: {
    canonical: 'https://www.bahrainnights.com/list-event',
  },
  openGraph: {
    title: 'List Your Event on Bahrain Nights',
    description: 'Promote your event on BahrainNights. Reach thousands of people looking for events in Bahrain.',
    type: 'website',
    locale: 'en_BH',
    url: 'https://www.bahrainnights.com/list-event',
  images: [OG_IMAGE],
  },
};

export default function ListEventLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
