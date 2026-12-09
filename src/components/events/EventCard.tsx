'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { MapPin, Clock, Calendar, Star, Repeat } from 'lucide-react';
import Link from 'next/link';
import { formatRecurrence } from '@/lib/utils/recurrence';
import { WeekDay, RecurrenceType } from '@/types/recurrence';
import SafeImage from '@/components/common/SafeImage';
import EventCategoryFallback from '@/components/events/EventCategoryFallback';

export interface Event {
  id: string;
  title: string;
  slug: string;
  description: string;
  image: string;
  category: string;
  categoryColor: string;
  venue: string;
  location: string;
  date: string;
  endDate?: string; // For multi-day events (e.g., "Oct 31, 2025 - Apr 17, 2026")
  /**
   * True for a single-night event that runs into the small hours.
   *
   * An overnight event shows its start day plus the time it runs to, NOT a
   * two-day range: "Fri, Nov 27" with "20:00 - 03:00". Its `end_date` is
   * the next day only because the party crosses midnight.
   */
  isOvernight?: boolean;
  /** The time the overnight event runs to, e.g. "03:00". */
  overnightEndTime?: string;
  time: string;
  price: string;
  isFree: boolean;
  isSoldOut?: boolean;
  isFeatured?: boolean;
  // Recurrence fields
  isRecurring?: boolean;
  recurrencePattern?: RecurrenceType | string | null;
  recurrenceDays?: WeekDay[] | string[] | null;
}

interface EventCardProps {
  event: Event;
  view?: 'grid' | 'list';
  index?: number;
}

const cardVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: {
      delay: i * 0.05,
      duration: 0.3,
      ease: 'easeOut' as const
    }
  })
};

/**
 * THE DATE LABEL ON THE CARD.
 *
 * Three cases:
 *
 *   overnight    "Fri, Nov 27" + "20:00 - 03:00"
 *                A single-night event that runs into the small hours. Its
 *                `end_date` is the next day only because it crosses
 *                midnight, so a two-day range would tell the visitor there
 *                is something on Saturday. There is not.
 *
 *   multi-day    "Fri, Mar 12 - Sun, Mar 14"
 *                A genuine multi-day event.
 *
 *   single       "Fri, Nov 27" + "20:00"
 */
export function eventDateLabel(event: {
  date: string;
  endDate?: string;
  time?: string;
  isOvernight?: boolean;
  overnightEndTime?: string;
}): { date: string; time: string | null } {
  if (event.isOvernight) {
    const start = event.time ? event.time.slice(0, 5) : '';
    const end = event.overnightEndTime ? event.overnightEndTime.slice(0, 5) : '';
    if (start && end) return { date: event.date, time: `${start} - ${end}` };
    if (start) return { date: event.date, time: `${start} - till late` };
    return { date: event.date, time: 'till late' };
  }
  if (event.endDate) return { date: `${event.date} - ${event.endDate}`, time: null };
  return { date: event.date, time: event.time ? event.time.slice(0, 5) : null };
}

function EventCard({ event, view = 'grid', index = 0 }: EventCardProps) {
  // Format recurrence for display
  const recurrenceText = event.isRecurring
    ? formatRecurrence(event.recurrencePattern || null, event.recurrenceDays || null, { short: true })
    : '';

  if (view === 'list') {
    return (
      <motion.div
        custom={index}
        variants={cardVariants}
        initial="hidden"
        animate="visible"
        whileHover={{ x: 4 }}
        className="group"
      >
        <Link href={`/events/${event.slug}`} className="block">
          <div className={`flex gap-4 bg-white/5 backdrop-blur-sm border ${event.isFeatured ? 'border-yellow-400/50 ring-1 ring-yellow-400/20' : 'border-white/10'} rounded-2xl overflow-hidden hover:border-yellow-400/50 transition-all duration-300`}>
            {/* Image */}
            <div className="relative w-48 h-32 flex-shrink-0 overflow-hidden">
              <SafeImage
                src={event.image}
                alt={event.title}
                title={event.title}
                fill
                imageClassName="object-cover object-top group-hover:scale-105 transition-transform duration-300"
                sizes="192px"
                placeholder={
                  <EventCategoryFallback
                    category={event.category}
                    title={event.title}
                    compact
                  />
                }
              />
              <div className={`absolute top-2 left-2 px-2 py-1 ${event.categoryColor} text-white text-xs font-bold rounded-full`}>
                {event.category}
              </div>
              {/* Featured Badge */}
              {event.isFeatured && (
                <div className="absolute top-2 right-2 px-2 py-1 bg-yellow-400 text-black text-xs font-bold rounded-full flex items-center gap-1 shadow-lg">
                  <Star className="w-3 h-3 fill-current" />
                  Featured
                </div>
              )}
            </div>

            {/* Content */}
            <div className="flex-1 py-3 pr-4">
              <div>
                <h3 className="text-lg font-bold text-white group-hover:text-yellow-400 transition-colors line-clamp-1">
                  {event.title}
                </h3>
                <p className="text-sm text-gray-400 line-clamp-1 mt-1">{event.description}</p>
              </div>

              <div className="flex items-center gap-4 mt-3 text-sm text-gray-400">
                <div className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-yellow-400" />
                  <span className="line-clamp-1">{event.venue}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-yellow-400" />
                  <span>
                    {(() => {
                      const l = eventDateLabel(event);
                      return l.time ? `${l.date} \u00b7 ${l.time}` : l.date;
                    })()}
                  </span>
                </div>
                {/* Only show time if it's actually set (not TBA/TBD/Time TBA) */}
                {event.time && !['TBA', 'TBD', 'Time TBA', 'time tba'].includes(event.time) && !event.time.toLowerCase().includes('tba') && (
                  <div className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-yellow-400" />
                    <span>{event.time}</span>
                  </div>
                )}
                {/* Recurrence Badge */}
                {recurrenceText && (
                  <div className="flex items-center gap-1 text-purple-400">
                    <Repeat className="w-3.5 h-3.5" />
                    <span>{recurrenceText}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </Link>
      </motion.div>
    );
  }

  // Grid view
  return (
    <motion.div
      custom={index}
      variants={cardVariants}
      initial="hidden"
      animate="visible"
      whileHover={{ y: -6 }}
      className="group"
    >
      <Link href={`/events/${event.slug}`} className="block">
        <div className={`relative bg-white/5 backdrop-blur-sm border ${event.isFeatured ? 'border-yellow-400/50 ring-1 ring-yellow-400/20' : 'border-white/10'} rounded-2xl overflow-hidden hover:border-yellow-400/50 transition-all duration-300`}>
          {/* Image Container */}
          <div className="relative aspect-video overflow-hidden">
            <SafeImage
              src={event.image}
              alt={event.title}
              title={event.title}
              fill
              imageClassName="object-cover object-top group-hover:scale-105 transition-transform duration-300"
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              placeholder={
                <EventCategoryFallback
                  category={event.category}
                  title={event.title}
                />
              }
            />

            {/* Gradient Overlay */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

            {/* Category Badge */}
            <div className={`absolute top-3 left-3 px-3 py-1 ${event.categoryColor} text-white text-xs font-bold rounded-full shadow-lg`}>
              {event.category}
            </div>

            {/* Featured Badge */}
            {event.isFeatured && (
              <div className="absolute top-3 right-3 px-3 py-1 bg-yellow-400 text-black text-xs font-bold rounded-full flex items-center gap-1 shadow-lg z-10">
                <Star className="w-3 h-3 fill-current" />
                Featured
              </div>
            )}

            {/* Date Badge - moved below featured if present */}
            <div className={`absolute ${event.isFeatured ? 'top-10' : 'top-3'} right-3 px-3 py-1 bg-black/70 backdrop-blur-sm text-white text-xs font-medium rounded-full`}>
              {(() => {
                const l = eventDateLabel(event);
                return l.time ? `${l.date} \u00b7 ${l.time}` : l.date;
              })()}
            </div>

            {/* Recurrence Badge */}
            {recurrenceText && (
              <div className="absolute bottom-3 left-3 px-2 py-1 bg-purple-500/90 backdrop-blur-sm text-white text-xs font-medium rounded-full flex items-center gap-1 shadow-lg">
                <Repeat className="w-3 h-3" />
                <span>{recurrenceText}</span>
              </div>
            )}

            {/* View Details Overlay */}
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300">
              <span className="px-6 py-2 bg-yellow-400 text-black font-bold rounded-full transform translate-y-4 group-hover:translate-y-0 transition-transform duration-300">
                View Details
              </span>
            </div>
          </div>

          {/* Content */}
          <div className="p-4">
            <h3 className="text-lg font-bold text-white group-hover:text-yellow-400 transition-colors line-clamp-2 mb-2">
              {event.title}
            </h3>

            <div className="space-y-2 text-sm text-gray-400">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-yellow-400 flex-shrink-0" />
                <span className="line-clamp-1">{event.venue}</span>
              </div>
              {/* Only show time if it's actually set (not TBA/TBD/Time TBA) */}
              {event.time && !['TBA', 'TBD', 'Time TBA', 'time tba'].includes(event.time) && !event.time.toLowerCase().includes('tba') && (
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-yellow-400 flex-shrink-0" />
                  <span>{event.time}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}

// Memoize to prevent unnecessary re-renders in lists
export default React.memo(EventCard, (prevProps, nextProps) => {
  return (
    prevProps.event.id === nextProps.event.id &&
    prevProps.event.isFeatured === nextProps.event.isFeatured &&
    prevProps.view === nextProps.view &&
    prevProps.index === nextProps.index
  );
});
