'use client';

import { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Phone, MessageCircle, Calendar, Menu, Navigation } from 'lucide-react';
import PlaceHero from './PlaceHero';
import PlaceActionBar from './PlaceActionBar';
import PlaceInfo from './PlaceInfo';
import PlaceGallery from './PlaceGallery';
import PlaceFeatures from './PlaceFeatures';
import { toSafeJsonLd } from '@/lib/json-ld';
import { extractYouTubeVideoId } from '@/lib/utils/youtube';
import PlaceOffers from './PlaceOffers';
import PlaceHours from './PlaceHours';
import PlaceEvents from './PlaceEvents';
import SimilarPlaces from './SimilarPlaces';
import PlaceShareModal from './PlaceShareModal';
import PlaceYouTubeVideo from './PlaceYouTubeVideo';
import PlaceReels, { VenueReel } from './PlaceReels';
import CrossPromoServices from '@/components/CrossPromoServices';
import type { Venue } from '@/types/database';
import type { Place, OpeningHours } from './PlaceCard';
import BookTableButton from './BookTableButton';

interface VenueEvent {
  id: string;
  title: string;
  slug: string;
  date: string;
  time: string;
  image: string;
  category: string;
}

interface VenueOffer {
  id: string;
  title: string;
  day: string;
  description: string;
  validUntil?: string;
  type?: 'ladies-night' | 'happy-hour' | 'brunch' | 'special';
}

interface PlaceDetailPageContentProps {
  venue: Venue;
  similarVenues: Venue[];
  events?: VenueEvent[];
  offers?: VenueOffer[];
  reels?: VenueReel[];
}

const categoryColors: Record<string, string> = {
  restaurant: 'bg-orange-500',
  cafe: 'bg-amber-600',
  lounge: 'bg-purple-600',
  bar: 'bg-blue-500',
  nightclub: 'bg-pink-500',
  'beach-club': 'bg-cyan-500',
  hotel: 'bg-indigo-500',
  spa: 'bg-teal-500',
  fitness: 'bg-green-500',
  entertainment: 'bg-red-500',
};

const categoryLabels: Record<string, string> = {
  restaurant: 'Restaurant',
  cafe: 'Cafe',
  lounge: 'Lounge',
  bar: 'Lounge',
  nightclub: 'Nightclub',
  'beach-club': 'Beach Club',
  hotel: 'Hotel',
  spa: 'Spa',
  fitness: 'Fitness',
  entertainment: 'Entertainment',
};

// Convert database venue to Place type for SimilarPlaces component
function venueToPlace(venue: Venue): Place {
  // Extract hideHours from opening_hours if it exists
  const openingHours = (venue.opening_hours as OpeningHours & { hideHours?: boolean }) || {};
  const hideHours = openingHours.hideHours === true;

  return {
    id: venue.id,
    name: venue.name,
    slug: venue.slug,
    category: venue.category,
    subcategory: venue.subcategories || [],
    description: venue.description || '',
    address: venue.address,
    area: venue.area,
    latitude: venue.latitude || 0,
    longitude: venue.longitude || 0,
    phone: venue.phone || undefined,
    email: venue.email || undefined,
    website: venue.website || undefined,
    instagram: venue.instagram || undefined,
    openingHours: openingHours,
    hideHours: hideHours,
    features: venue.features || [],
    images: venue.cover_image_url
      ? [venue.cover_image_url, ...(venue.gallery || [])]
      : (venue.gallery || []),
    /*
     * UNDEFINED, NOT AN EMPTY STRING.
     *
     * An empty string is not a missing logo - it is an invalid image
     * source, and it renders as a broken tile. `undefined` means
     * "there is no logo", and the tiles that show it are guarded.
     */
    logo: venue.logo_url || undefined,
    upcomingEventsCount: 0,
  };
}

export default function PlaceDetailPageContent({ venue, similarVenues, events = [], offers = [], reels = [] }: PlaceDetailPageContentProps) {
  const [shareModalOpen, setShareModalOpen] = useState(false);

  /**
   * IS THIS VENUE'S VIDEO ITS COVER?
   *
   * The same condition the hero uses to decide whether to play the video
   * over the cover image: the venue's flag is on AND its YouTube URL
   * actually yields a video id.
   *
   * It is computed here, once, so the hero and the video card below can
   * never disagree. If they disagreed, the video would play twice on one
   * page — once as the hero and once in the card further down.
   *
   * The id is parsed with the SHARED parser
   * (@/lib/utils/youtube), the same one the hero uses. A second parser
   * would be a second opinion about the same URL, and the two would
   * eventually disagree.
   */
  const videoUsedAsCover = Boolean(
    venue.use_video_as_cover && extractYouTubeVideoId(venue.youtube_url)
  );

  /**
   * THE SINGLE MOBILE ACTION BAR
   *
   * There used to be TWO bars on a phone: the sticky top bar
   * (PlaceActionBar) and a second hardcoded one fixed to the bottom. Call,
   * WhatsApp and Directions appeared twice, and Directions a third time as
   * "Get Directions" in the Location card.
   *
   * Worse: at 390px only about three buttons of the TOP row fit, so Book
   * Table and Menu — the two commercial buttons, the ones a venue pays to
   * have — were pushed off-screen behind a horizontal scroll with no scroll
   * affordance. On mobile they were unreachable.
   *
   * So the top bar is now desktop only (`hidden lg:block` in
   * PlaceActionBar) and this bottom bar is the only one on a phone. A
   * thumb reaches the bottom of a phone screen, so that is where the
   * actions belong.
   *
   * EVERY ACTION IS SHOWN - NOTHING IS TRUNCATED
   *
   * The first version showed only the first THREE available actions, in
   * the order booking, menu, whatsapp, call. For a venue with a booking
   * URL, a menu URL and a WhatsApp number that filled all three slots,
   * and CALL WAS DROPPED - the phone number a venue pays to have, gone
   * from the only bar on the phone.
   *
   * So the bar now shows EVERY action whose data exists: Book Table,
   * Menu, Call and WhatsApp. They are laid out to FIT, not to be cut off:
   * the row wraps onto a second line when there are four, the labels
   * shrink, and the icons stay. Nothing is ever off-screen, and nothing
   * is ever missing.
   *
   * DIRECTIONS IS HERE TOO
   *
   * It was removed on the grounds that the Location card already has a
   * "Get Directions" button. But that card is BELOW the fold, and the
   * point of the bottom bar is that a thumb can reach it without
   * scrolling. A directions button that is only reachable after a scroll
   * is not a directions button. It is in the bar, and the Location card
   * keeps its own button for the desktop layout.
   *
   * THE ORDER
   *
   *   1. Book Table (booking_url) — the money button
   *   2. Menu (menu_url)
   *   3. Call (phone) — a phone call is the point of a phone number
   *   4. WhatsApp (whatsapp)
   *   5. Directions — only when there is somewhere to go
   */
  const mobileBarActions = useMemo(() => {
    const hasDirections = Boolean(
      venue.google_maps_url || (venue.latitude && venue.longitude)
    );
    return {
      booking: Boolean(venue.booking_url),
      menu: Boolean(venue.menu_url),
      call: Boolean(venue.phone),
      whatsapp: Boolean(venue.whatsapp),
      directions: hasDirections,
    };
  }, [
    venue.booking_url,
    venue.menu_url,
    venue.phone,
    venue.whatsapp,
    venue.google_maps_url,
    venue.latitude,
    venue.longitude,
  ]);

  /**
   * THE DIRECTIONS LINK
   *
   * The same logic the Location card uses, so there is ONE opinion about
   * where a venue is.
   */
  const directionsUrl = useMemo(() => {
    if (venue.google_maps_url) return venue.google_maps_url;
    if (venue.latitude && venue.longitude) {
      return `https://www.google.com/maps/dir/?api=1&destination=${venue.latitude},${venue.longitude}`;
    }
    return null;
  }, [venue.google_maps_url, venue.latitude, venue.longitude]);

  /**
   * WHATSAPP
   *
   * The number-normalising logic below is the SAME logic that was already
   * in this bar, moved here so that there is exactly ONE copy of it. A
   * second copy would be a second opinion about the same number, and the
   * two would eventually disagree. Its behaviour is unchanged.
   */
  const handleWhatsApp = () => {
    if (!venue.whatsapp) return;
    let cleanNumber = venue.whatsapp.replace(/[\s\-\(\)]/g, '');
    if (cleanNumber.startsWith('00')) {
      cleanNumber = '+' + cleanNumber.slice(2);
    }
    if (!cleanNumber.startsWith('+')) {
      if (cleanNumber.startsWith('973')) {
        cleanNumber = '+' + cleanNumber;
      } else {
        cleanNumber = '+973' + cleanNumber;
      }
    }
    const message = encodeURIComponent(`Hi! I found ${venue.name} on BahrainNights.`);
    window.open(`https://wa.me/${cleanNumber.replace('+', '')}?text=${message}`, '_blank');
  };

  // Parse opening hours from JSON
  const { openingHours, hideHours } = useMemo(() => {
    let hours: OpeningHours = {};
    if (!venue.opening_hours) return { openingHours: hours, hideHours: false };
    if (typeof venue.opening_hours === 'string') {
      try {
        hours = JSON.parse(venue.opening_hours);
      } catch {
        return { openingHours: {}, hideHours: false };
      }
    } else {
      hours = venue.opening_hours as OpeningHours;
    }
    // Extract hideHours flag from the opening_hours object
    const hideHoursFlag = (hours as Record<string, unknown>).hideHours === true;
    return { openingHours: hours, hideHours: hideHoursFlag };
  }, [venue.opening_hours]);

  // Calculate if open now and today's hours
  const { isOpen, todayHours } = useMemo(() => {
    // If hours are hidden, don't show open/closed status
    if (hideHours) {
      return { isOpen: null, todayHours: null };
    }

    const now = new Date();
    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const today = days[now.getDay()];
    const hours = openingHours[today];

    if (!hours || hours === 'closed') {
      return { isOpen: false, todayHours: 'Closed today' };
    }

    if (typeof hours !== 'object' || !hours.open || !hours.close) {
      return { isOpen: false, todayHours: 'Hours not available' };
    }

    const currentTime = now.getHours() * 100 + now.getMinutes();
    const openTime = parseInt(hours.open.replace(':', ''));
    const closeTime = parseInt(hours.close.replace(':', ''));

    const formatTime = (time: string) => {
      if (!time || !time.includes(':')) return 'N/A';
      const [h, m] = time.split(':').map(Number);
      if (isNaN(h) || isNaN(m)) return 'N/A';
      const period = h >= 12 ? 'PM' : 'AM';
      const displayHours = h % 12 || 12;
      return `${displayHours}:${m.toString().padStart(2, '0')} ${period}`;
    };

    let isCurrentlyOpen = false;
    if (closeTime < openTime) {
      isCurrentlyOpen = currentTime >= openTime || currentTime <= closeTime;
    } else {
      isCurrentlyOpen = currentTime >= openTime && currentTime <= closeTime;
    }

    return {
      isOpen: isCurrentlyOpen,
      todayHours: `${formatTime(hours.open)} - ${formatTime(hours.close)}`,
    };
  }, [openingHours, hideHours]);

  const placeUrl = typeof window !== 'undefined'
    ? window.location.href
    : `https://www.bahrainnights.com/places/${venue.slug}`;

  // Get images for gallery
  const images = venue.gallery && venue.gallery.length > 0
    ? venue.gallery
    : venue.cover_image_url
      ? [venue.cover_image_url]
      : [];

  // Convert similar venues to Place format
  const similarPlaces = similarVenues.map(venueToPlace);

  return (
    <>
      {/* JSON-LD Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: toSafeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'LocalBusiness',
            name: venue.name,
            description: venue.description?.slice(0, 200) || '',
            image: venue.cover_image_url || images[0],
            url: placeUrl,
            telephone: venue.phone,
            email: venue.email,
            address: {
              '@type': 'PostalAddress',
              streetAddress: venue.address,
              addressLocality: venue.area,
              addressCountry: 'BH',
            },
            geo: venue.latitude && venue.longitude ? {
              '@type': 'GeoCoordinates',
              latitude: venue.latitude,
              longitude: venue.longitude,
            } : undefined,
          }),
        }}
      />

      <div className="bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-white min-h-screen">
        {/* Hero Section */}
        <PlaceHero
          name={venue.name}
          category={categoryLabels[venue.category] || venue.category}
          categoryColor={categoryColors[venue.category] || 'bg-gray-500'}
          subcategory={venue.subcategories || []}
          area={venue.area}
          coverImage={venue.cover_image_url || images[0] || '/placeholder-venue.svg'}
          logo={venue.logo_url || '/placeholder-logo.svg'}
          isOpen={isOpen}
          todayHours={todayHours}
          onShareClick={() => setShareModalOpen(true)}
          venueId={venue.id}
          youtubeUrl={venue.youtube_url}
          useVideoAsCover={venue.use_video_as_cover}
        />

        {/* Action Bar */}
        <PlaceActionBar
          phone={venue.phone || undefined}
          whatsapp={venue.whatsapp || undefined}
          latitude={venue.latitude || undefined}
          longitude={venue.longitude || undefined}
          googleMapsUrl={venue.google_maps_url}
          bookingUrl={venue.booking_url || undefined}
          menuUrl={venue.menu_url || undefined}
          instagram={venue.instagram || undefined}
          website={venue.website || undefined}
          name={venue.name}
          venueSlug={venue.slug}
        />

        {/* Main Content */}
        <div className="max-w-7xl mx-auto px-4 py-10">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Left Column */}
            <div className="lg:col-span-2 space-y-8">
              {/* 1. Description */}
              <PlaceInfo description={venue.description || 'No description available.'} />

              {/* 2. YouTube Video */}
              {/*
                NOT RENDERED WHEN THE VIDEO IS THE COVER.

                If the venue plays its YouTube video as the hero, the same
                video must not also play further down the page — two copies
                of the same video on one page is the duplicate-playback
                defect this guard exists to prevent.

                The condition is the SAME one the hero uses: the flag is on
                AND the URL yields a video id. If either is false the video
                is not the cover, so the card below still renders exactly as
                it did before.

                Note the reduced-motion case: the hero shows the static image
                for a visitor who asked for reduced motion, but the video
                card is still hidden. The card is a deliberate block that
                plays on click, and the visitor chose to avoid motion, so
                hiding it is the correct outcome — the video is still
                reachable from the venue's own links.
              */}
              {venue.youtube_url && !videoUsedAsCover && (
                <PlaceYouTubeVideo youtubeUrl={venue.youtube_url} venueName={venue.name} />
              )}

              {/* 3. Photos Gallery */}
              {images.length > 0 && (
                <PlaceGallery images={images} name={venue.name} />
              )}

              {/* 4. Instagram Reels */}
              {reels.length > 0 && (
                <PlaceReels reels={reels} venueName={venue.name} />
              )}

              {/* 5. Features */}
              {venue.features && venue.features.length > 0 && (
                <PlaceFeatures features={venue.features} />
              )}

              {/* 6. Upcoming Events */}
              <PlaceEvents
                events={events.map(e => ({
                  ...e,
                  categoryColor: categoryColors[e.category] || 'bg-purple-600',
                }))}
                venueName={venue.name}
                venueSlug={venue.slug}
              />

              {/* 7. Offers */}
              <PlaceOffers offers={offers} />
            </div>

            {/* Right Column */}
            <div className="space-y-6">
              <PlaceHours
                openingHours={openingHours}
                hideHours={hideHours}
                phone={venue.phone || undefined}
                email={venue.email || undefined}
                website={venue.website || undefined}
                instagram={venue.instagram || undefined}
                facebook={venue.facebook || undefined}
                latitude={venue.latitude}
                longitude={venue.longitude}
                address={venue.address}
                area={venue.area}
                venueName={venue.name}
                googleMapsUrl={venue.google_maps_url}
              />

              {/* Like Count Card */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.1 }}
                className="bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl p-6"
              >
                <h3 className="text-lg font-bold text-white mb-3">Popularity</h3>
                {/*
                  THE FLEX CONTAINER - ONE CHILD.

                  The views figure used to be here too, with its own
                  clock-style label, and most venues showed "0
                  Views". A public zero is worse than no number, and
                  it contradicts the standing rule that venue
                  partners are not shown visitor statistics.

                  So only the Likes figure is displayed. The data is
                  NOT removed - the counting stays, the tracking
                  stays, and the admin keeps the view counts. Only
                  the public display goes.

                  The flex container stays, so with one child the
                  figure sits left, which is correct.
                */}
                <div className="flex items-center gap-4">
                  <div>
                    <p className="text-2xl font-bold text-red-400">{venue.like_count || 0}</p>
                    <p className="text-gray-400 text-sm">Likes</p>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>

          {/* Bottom Sections */}
          {similarPlaces.length > 0 && (
            <div className="mt-16 space-y-12">
              <SimilarPlaces
                title="Similar Places"
                places={similarPlaces}
                viewAllHref={`/places?category=${venue.category}`}
              />
            </div>
          )}

          {/* Event Production Services */}
          <div className="mt-12">
            <CrossPromoServices context="venue" compact />
          </div>
        </div>

        {/*
          THE SINGLE MOBILE ACTION BAR.

          The top bar (PlaceActionBar) is desktop only now, so this is the
          ONLY action bar on a phone. The buttons are the first three
          available in the order Book Table, Menu, WhatsApp, Call.

          Book Table and Menu reuse the exact styling PlaceActionBar already
          gives them — the yellow/orange/pink gradient with black bold text
          for the one that sells the table, and the white/10 bordered style
          for the menu — so the commercial button reads as the primary one
          on mobile too.

          Directions is deliberately absent: the Location card has
          the Location card's "Get Directions" is below the fold, and the
          point of a bottom bar is that a thumb reaches it without
          scrolling.
        */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-slate-950/95 backdrop-blur-xl border-t border-white/10 p-4">
          {/*
            THE ROW WRAPS.

            With four or five actions, a single row of flex-1 buttons
            gets too narrow to read. `flex-wrap` puts the overflow on
            a second line instead of pushing it off-screen, and the
            `min-w-[68px]` on each button keeps every label legible.
          */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Book Table - the money button */}
            {mobileBarActions.booking && venue.booking_url && (
              <BookTableButton
                bookingUrl={venue.booking_url}
                venueSlug={venue.slug}
                className="flex-1 min-w-[68px] flex items-center justify-center gap-1.5 px-2 py-3 bg-gradient-to-r from-yellow-400 via-orange-500 to-pink-500 rounded-xl text-black font-bold text-xs sm:text-sm"
              >
                <Calendar className="w-4 h-4" />
                Book Table
              </BookTableButton>
            )}
            {/* Menu */}
            {mobileBarActions.menu && venue.menu_url && (
              <motion.a
                href={venue.menu_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-w-[68px] flex items-center justify-center gap-1.5 px-2 py-3 bg-white/10 border border-white/20 rounded-xl text-white font-semibold text-xs sm:text-sm"
                whileTap={{ scale: 0.98 }}
              >
                <Menu className="w-4 h-4" />
                Menu
              </motion.a>
            )}
            {/* WhatsApp button */}
            {mobileBarActions.whatsapp && venue.whatsapp && (
              <motion.button
                onClick={handleWhatsApp}
                className="flex-1 min-w-[68px] flex items-center justify-center gap-1.5 px-2 py-3 bg-gradient-to-r from-[#25D366] to-[#128C7E] rounded-xl text-white font-semibold text-xs sm:text-sm"
                whileTap={{ scale: 0.98 }}
              >
                <MessageCircle className="w-4 h-4" />
                WhatsApp
              </motion.button>
            )}
            {/* Call - a phone call is the point of a phone number */}
            {mobileBarActions.call && venue.phone && (
              <motion.a
                href={`tel:${venue.phone}`}
                className="flex-1 min-w-[68px] flex items-center justify-center gap-1.5 px-2 py-3 bg-gradient-to-r from-green-500 to-emerald-600 rounded-xl text-white font-semibold text-xs sm:text-sm"
                whileTap={{ scale: 0.98 }}
              >
                <Phone className="w-4 h-4" />
                Call
              </motion.a>
            )}
            {/* Directions - the Location card is below the fold, so the
                bottom bar needs its own */}
            {mobileBarActions.directions && directionsUrl && (
              <motion.a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-w-[68px] flex items-center justify-center gap-1.5 px-2 py-3 bg-gradient-to-r from-blue-500 to-indigo-600 rounded-xl text-white font-semibold text-xs sm:text-sm"
                whileTap={{ scale: 0.98 }}
              >
                <Navigation className="w-4 h-4" />
                Directions
              </motion.a>
            )}
          </div>
        </div>

        {/* Share Modal */}
        <PlaceShareModal
          isOpen={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          title={venue.name}
          url={placeUrl}
        />

        <div className="h-32 lg:hidden" />
      </div>
    </>
  );
}
