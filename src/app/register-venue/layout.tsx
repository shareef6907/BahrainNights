import { OG_IMAGE } from '@/lib/og';
import { Metadata } from 'next';

export const metadata: Metadata = {
  // `absolute` because the title already ends with "on Bahrain Nights" and
  // the layout template appends "| Bahrain Nights" again.
  title: {
    absolute: 'Register Your Venue on Bahrain Nights',
  },
  description: 'List your restaurant, lounge, or venue on BahrainNights. Reach thousands of people looking for the best places in Bahrain.',
  alternates: {
    canonical: 'https://www.bahrainnights.com/register-venue',
  },
  openGraph: {
    title: 'Register Your Venue on Bahrain Nights',
    description: 'List your restaurant, lounge, or venue on BahrainNights.',
    type: 'website',
    locale: 'en_BH',
    url: 'https://www.bahrainnights.com/register-venue',
  images: [OG_IMAGE],
  },
};

export default function RegisterVenueLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
