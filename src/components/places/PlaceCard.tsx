'use client';

import React, { useCallback } from 'react';
import { motion } from 'framer-motion';
import Image from 'next/image';
import Link from 'next/link';
import { MapPin, Phone, Navigation, Instagram, Star, Crown } from 'lucide-react';
import { LikeButton } from '@/components/ui/LikeButton';
import { CATEGORY_COLORS, CATEGORY_LABELS } from '@/lib/constants/categoryColors';
import { isOpenNow } from '@/lib/utils/openingHours';

export interface OpeningHours {
  [key: string]: { open: string; close: string } | 'closed';
}

export interface Place {
  id: string;
  name: string;
  slug: string;
  category: string; // More flexible to support any category from database
  subcategory: string[];
  description: string;
  address: string;
  area: string;
  latitude: number;
  longitude: number;
  phone?: string;
  email?: string;
  website?: string;
  instagram?: string;
  openingHours: OpeningHours;
  hideHours?: boolean; // If true, don't show open/closed status
  features: string[];
  images: string[];
  /*
   * THE LOGO IS OPTIONAL.
   *
   * A venue with no logo has no logo - and an empty string is not a
   * logo. `next/image` with an empty `src` is not a missing image, it
   * is a broken render, and the tile that holds it comes out as a
   * solid white square on the page.
   *
   * So it is `undefined` when there is no logo, and the tiles that
   * render it are guarded.
   */
  logo?: string;
  upcomingEventsCount: number;
  likeCount?: number; // For sorting by popularity
  is_featured?: boolean; // Featured venues appear at top with badge
  membership_tier?: 'free' | 'premium' | 'gold' | 'founding_partner'; // Membership tier for badges
  country?: string; // The venue's country — the Places country selector filters on it
}

interface PlaceCardProps {
  place: Place;
  index: number;
}

function PlaceCard({ place, index }: PlaceCardProps) {
  const open = isOpenNow(place.openingHours);
  const colors = CATEGORY_COLORS[place.category] || CATEGORY_COLORS.restaurant;

  const handlePhone = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    window.location.href = `tel:${place.phone}`;
  };

  const handleDirections = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`, '_blank');
  };

  const handleInstagram = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (place.instagram) {
      window.open(`https://instagram.com/${place.instagram}`, '_blank');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.3, ease: 'easeOut' as const }}
    >
      <Link href={`/places/${place.slug}`}>
        <div className="group bg-slate-800/50 rounded-2xl overflow-hidden border border-white/5 hover:border-white/20 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-black/20">
          {/* Image Container */}
          <div className="relative aspect-video overflow-hidden">
            <Image
              src={place.images[0]}
              alt={place.name}
              fill
              className="object-cover transition-transform duration-500 group-hover:scale-110"
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            />

            {/* Gradient Overlay */}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-900/90 via-transparent to-transparent" />

            {/* Category Badge */}
            <div className={`absolute top-3 left-3 px-3 py-1 ${colors.bg} rounded-full`}>
              <span className="text-xs font-bold text-white">
                {CATEGORY_LABELS[place.category]}
              </span>
            </div>

            {/* Membership Tier Badge - shown in top-right corner */}
            {place.membership_tier === 'gold' && (
              <div className="absolute top-3 right-3 px-3 py-1 bg-gradient-to-r from-amber-400 to-yellow-500 rounded-full flex items-center gap-1 shadow-lg">
                <Crown className="w-3 h-3 text-black fill-black" />
                <span className="text-xs font-bold text-black">Gold Partner</span>
              </div>
            )}
            {place.membership_tier === 'premium' && (
              <div className="absolute top-3 right-3 px-3 py-1 bg-gradient-to-r from-blue-400 to-cyan-500 rounded-full flex items-center gap-1 shadow-lg">
                <Star className="w-3 h-3 text-white fill-white" />
                <span className="text-xs font-bold text-white">Premium</span>
              </div>
            )}
            {place.membership_tier === 'founding_partner' && (
              <div className="absolute top-3 right-3 px-3 py-1 bg-gradient-to-r from-emerald-400 to-green-500 rounded-full flex items-center gap-1 shadow-lg">
                <span className="text-xs font-bold text-white">Founding Partner</span>
              </div>
            )}
            {/* Featured Badge - only show if no membership badge */}
            {place.is_featured && (!place.membership_tier || place.membership_tier === 'free') && (
              <div className="absolute top-3 right-3 px-3 py-1 bg-gradient-to-r from-yellow-400 to-amber-500 rounded-full flex items-center gap-1 shadow-lg">
                <Star className="w-3 h-3 text-black fill-black" />
                <span className="text-xs font-bold text-black">Featured</span>
              </div>
            )}

            {/* Logo - only when the venue HAS one */}
            {place.logo && (
              <div className="absolute bottom-3 left-3 w-12 h-12 rounded-xl shadow-lg overflow-hidden ring-2 ring-white/20">
                <Image
                  src={place.logo}
                  alt={`${place.name} logo`}
                  fill
                  className="object-cover"
                  sizes="48px"
                />
              </div>
            )}

            {/* Hover Overlay */}
            <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center gap-3">
              <motion.div
                className="px-4 py-2 bg-white text-black font-semibold rounded-lg cursor-pointer"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
              >
                View Details
              </motion.div>
              {place.upcomingEventsCount > 0 && (
                <motion.div
                  className="px-4 py-2 bg-gradient-to-r from-yellow-400 to-orange-500 text-black font-semibold rounded-lg cursor-pointer"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  {place.upcomingEventsCount} Events
                </motion.div>
              )}
            </div>
          </div>

          {/* Content */}
          <div className="p-4">
            {/* Name and Open Status */}
            <div className="flex items-start justify-between gap-2 mb-2">
              <h3 className="text-lg font-bold text-white group-hover:text-yellow-400 transition-colors line-clamp-1">
                {place.name}
              </h3>
              {!place.hideHours && (
                <div className={`flex items-center gap-1.5 flex-shrink-0 ${open ? 'text-green-400' : 'text-red-400'}`}>
                  <div className={`w-2 h-2 rounded-full ${open ? 'bg-green-400' : 'bg-red-400'}`} />
                  <span className="text-xs font-medium">{open ? 'Open' : 'Closed'}</span>
                </div>
              )}
            </div>

            {/* Cuisine/Type Tags */}
            <div className="flex flex-wrap gap-1.5 mb-2">
              {place.subcategory.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className={`px-2 py-0.5 text-xs font-medium ${colors.text} bg-white/5 rounded-md`}
                >
                  {tag}
                </span>
              ))}
            </div>

            {/* Location */}
            <div className="flex items-center gap-1.5 text-gray-400 text-sm mb-2">
              <MapPin className="w-3.5 h-3.5" />
              <span className="line-clamp-1">{place.area}</span>
            </div>

            {/* Description */}
            <p className="text-gray-400 text-sm line-clamp-2 mb-3">
              {place.description}
            </p>

            {/* Quick Actions */}
            <div className="flex items-center gap-2 pt-2 border-t border-white/10">
              <button
                onClick={handlePhone}
                className="flex items-center justify-center w-9 h-9 bg-white/5 hover:bg-green-500/20 hover:text-green-400 rounded-lg text-gray-400 transition-colors"
                title="Call"
              >
                <Phone className="w-4 h-4" />
              </button>
              <button
                onClick={handleDirections}
                className="flex items-center justify-center w-9 h-9 bg-white/5 hover:bg-blue-500/20 hover:text-blue-400 rounded-lg text-gray-400 transition-colors"
                title="Directions"
              >
                <Navigation className="w-4 h-4" />
              </button>
              {place.instagram && (
                <button
                  onClick={handleInstagram}
                  className="flex items-center justify-center w-9 h-9 bg-white/5 hover:bg-pink-500/20 hover:text-pink-400 rounded-lg text-gray-400 transition-colors"
                  title="Instagram"
                >
                  <Instagram className="w-4 h-4" />
                </button>
              )}
              <div className="ml-auto" onClick={(e) => e.preventDefault()}>
                <LikeButton
                  venueId={place.id}
                  initialLikeCount={place.likeCount || 0}
                  size="sm"
                />
              </div>
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}

// Memoize to prevent unnecessary re-renders in lists
export default React.memo(PlaceCard, (prevProps, nextProps) => {
  return (
    prevProps.place.id === nextProps.place.id &&
    prevProps.index === nextProps.index
  );
});
