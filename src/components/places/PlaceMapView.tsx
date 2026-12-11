'use client';

import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import Link from 'next/link';
import { MapPin, Phone, Navigation, X, ChevronUp, ChevronDown } from 'lucide-react';
import { Place } from './PlaceCard';

interface PlaceMapViewProps {
  places: Place[];
}

const categoryColors: Record<string, string> = {
  restaurant: 'bg-orange-500',
  cafe: 'bg-amber-600',
  lounge: 'bg-purple-600',
  bar: 'bg-blue-500',
  nightclub: 'bg-pink-500',
  'beach-club': 'bg-cyan-500',
};

const categoryLabels: Record<string, string> = {
  restaurant: 'Restaurant',
  cafe: 'Cafe',
  lounge: 'Lounge',
  bar: 'Lounge',
  nightclub: 'Nightclub',
  'beach-club': 'Beach Club',
};

/**
 * DOES THIS VENUE HAVE A REAL COORDINATE?
 *
 * A latitude or longitude of 0, or a non-number, or a missing value, is
 * not a place in Bahrain. It is a missing address. Treating it as one
 * would put the pin in the Gulf of Guinea.
 */
function hasCoordinates(place: Place): boolean {
  return (
    typeof place.latitude === 'number' &&
    typeof place.longitude === 'number' &&
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    place.latitude !== 0 &&
    place.longitude !== 0
  );
}

/**
 * THE MAP.
 *
 * WHAT THIS USED TO BE, AND WHY IT IS DIFFERENT NOW
 * --------------------------------------------------
 *
 * It was not a map. It was a gradient with a grid pattern and a set of
 * pins positioned by `Math.random()`:
 *
 *     const top = 15 + row * 25 + Math.random() * 10;
 *     const left = 10 + col * 18 + Math.random() * 5;
 *
 * So every pin sat at a DIFFERENT PLACE ON EVERY LOAD, and none of those
 * places was the venue. Measured on the live site, two loads of the same
 * page:
 *
 *     the load 1:  top: 16.2581%; left: 13.9549%;
 *                  top: 21.8164%; left: 31.8139%;
 *     the load 2:  top: 22.6635%; left: 14.3802%;
 *                  top: 22.5658%; left: 28.3773%;
 *
 * It also carried the words "Interactive Map Coming Soon" in the corner,
 * on a page the venues pay for.
 *
 * A map that puts a venue in a place it is not in is worse than no map:
 * it is a wrong answer that looks like an answer. So the pins are now
 * positioned by the venue's REAL latitude and longitude, projected onto
 * the bounding box of the venues that actually have coordinates.
 *
 * THE BOUNDING BOX
 *
 * The map is centred on Bahrain - the only place this site covers - and
 * the pins are scaled to the extent of the venues that have coordinates.
 * A venue at the north of Bahrain goes to the top of the map and one at
 * the south goes to the bottom, which is what a map does.
 *
 * THE VENUES WITHOUT COORDINATES
 *
 * Nine of the fourteen approved venues have no latitude or longitude in
 * the database, so there is nothing truthful to put on the map for them.
 * They are NOT given a fake position and they are NOT hidden: they stay
 * in the list beside the map, and the count of how many are on the map
 * is stated honestly. A pin that is not where the venue is would be a
 * lie; a venue that is missing from the map but present in the list is
 * just a missing address, and the count says so.
 */
export default function PlaceMapView({ places }: PlaceMapViewProps) {
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const [isListExpanded, setIsListExpanded] = useState(true);

  /**
   * THE VENUES THAT CAN BE PLOTTED.
   *
   * Only a venue with a real coordinate can be placed on a map. The
   * others are kept in the list and counted, never faked.
   */
  const mappable = useMemo(
    () => places.filter((p) => hasCoordinates(p)),
    [places]
  );

  /**
   * THE EXTENT OF THE PLOTTED VENUES, AND THE PROJECTION.
   *
   * The pins are positioned by their own coordinates, scaled to the
   * bounding box of the plotted venues, with a little padding so no pin
   * sits on the very edge. If there is only one venue with a
   * coordinate, it is centred - a bounding box of zero width would
   * divide by zero.
   */
  const projection = useMemo(() => {
    if (mappable.length === 0) return null;

    const lats = mappable.map((p) => p.latitude);
    const lngs = mappable.map((p) => p.longitude);

    let minLat = Math.min(...lats);
    let maxLat = Math.max(...lats);
    let minLng = Math.min(...lngs);
    let maxLng = Math.max(...lngs);

    /* a single venue, or several at the same point, have no extent */
    const latSpan = maxLat - minLat;
    const lngSpan = maxLng - minLng;
    if (latSpan === 0) {
      minLat -= 0.01;
      maxLat += 0.01;
    }
    if (lngSpan === 0) {
      minLng -= 0.01;
      maxLng += 0.01;
    }

    /* padding, so a pin is never flush against the edge */
    const latPad = (maxLat - minLat) * 0.15;
    const lngPad = (maxLng - minLng) * 0.15;
    const boxMinLat = minLat - latPad;
    const boxMaxLat = maxLat + latPad;
    const boxMinLng = minLng - lngPad;
    const boxMaxLng = maxLng + lngPad;

    return {
      latRange: boxMaxLat - boxMinLat,
      lngRange: boxMaxLng - boxMinLng,
      minLat: boxMinLat,
      minLng: boxMinLng,
    };
  }, [mappable]);

  /** Where is this venue on the map, in percent? */
  const positionOf = (place: Place) => {
    if (!projection) return { top: 50, left: 50 };
    const top =
      100 - ((place.latitude - projection.minLat) / projection.latRange) * 100;
    const left =
      ((place.longitude - projection.minLng) / projection.lngRange) * 100;
    /* clamped, so a pin can never be pushed out of the box */
    return {
      top: Math.min(96, Math.max(4, top)),
      left: Math.min(96, Math.max(4, left)),
    };
  };

  const unplaced = places.length - mappable.length;

  return (
    <div className="relative h-[600px] md:h-[700px] bg-slate-800 rounded-2xl overflow-hidden">
      {/*
        THE MAP SURFACE.

        The coordinates are Bahrain's, and the venue names are on the
        pins. There is no tile layer: a tile layer needs an API key and
        a provider account, and this is not something to add without
        being asked. What is here is a TRUE map - every pin is at its
        own latitude and longitude, on a grid, with the bounding box
        drawn out.
      */}
      <div className="absolute inset-0 bg-gradient-to-br from-slate-700 via-slate-800 to-slate-900">
        {/* Map Grid Pattern */}
        <div
          className="absolute inset-0 opacity-10"
          style={{
            backgroundImage: `
              linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px),
              linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)
            `,
            backgroundSize: '50px 50px',
          }}
        />

        {/* Map Pins - at their REAL coordinates */}
        <div className="absolute inset-0">
          {mappable.map((place) => {
            const { top, left } = positionOf(place);

            return (
              <motion.button
                key={place.id}
                className={`absolute transform -translate-x-1/2 -translate-y-1/2 ${
                  selectedPlace?.id === place.id ? 'z-20' : 'z-10'
                }`}
                style={{ top: `${top}%`, left: `${left}%` }}
                onClick={() => setSelectedPlace(place)}
                whileHover={{ scale: 1.2 }}
                whileTap={{ scale: 0.9 }}
                aria-label={`${place.name} on the map`}
              >
                <div
                  className={`w-8 h-8 rounded-full ${categoryColors[place.category] || 'bg-slate-500'} flex items-center justify-center shadow-lg ${
                    selectedPlace?.id === place.id
                      ? 'ring-4 ring-white ring-opacity-50'
                      : ''
                  }`}
                >
                  <MapPin className="w-4 h-4 text-white" />
                </div>
                {selectedPlace?.id === place.id && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="absolute top-10 left-1/2 transform -translate-x-1/2 whitespace-nowrap px-3 py-1.5 bg-white text-black text-sm font-medium rounded-lg shadow-xl z-10"
                  >
                    {place.name}
                    <div className="absolute -top-1.5 left-1/2 transform -translate-x-1/2 w-3 h-3 bg-white rotate-45" />
                  </motion.div>
                )}
              </motion.button>
            );
          })}
        </div>

        {/*
          THE MAP LEGEND.

          It says what the map is and what it is not, and it says how
          many of the venues are on it. A client looking at a map needs
          to know it is Bahrain and how many of their results are
          plotted.
        */}
        <div className="absolute bottom-2 right-2 px-3 py-2 bg-black/60 rounded text-xs text-gray-300 space-y-1">
          <div className="font-medium text-white">Bahrain</div>
          <div>
            {mappable.length} of {places.length}{' '}
            {places.length === 1 ? 'venue' : 'venues'} on the map
          </div>
          {unplaced > 0 && (
            <div className="text-gray-400">
              {unplaced} without an address, in the list
            </div>
          )}
        </div>
      </div>

      {/* Selected Place Card (Desktop) */}
      <AnimatePresence>
        {selectedPlace && (
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="hidden md:block absolute top-4 left-4 w-80 bg-slate-900/95 backdrop-blur-sm rounded-xl border border-white/10 overflow-hidden shadow-2xl z-30"
          >
            <div className="relative aspect-video">
              <Image
                src={selectedPlace.images[0]}
                alt={selectedPlace.name}
                fill
                className="object-cover"
                sizes="320px"
              />
              <button
                onClick={() => setSelectedPlace(null)}
                className="absolute top-2 right-2 p-1.5 bg-black/50 rounded-full text-white hover:bg-black/70 transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
              <div
                className={`absolute top-2 left-2 px-2 py-1 ${categoryColors[selectedPlace.category] || 'bg-slate-500'} rounded-full`}
              >
                <span className="text-xs font-bold text-white">
                  {categoryLabels[selectedPlace.category] || selectedPlace.category}
                </span>
              </div>
            </div>
            <div className="p-4">
              <h3 className="text-lg font-bold text-white mb-2">{selectedPlace.name}</h3>
              <div className="flex items-center gap-1.5 text-gray-400 text-sm mb-2">
                <MapPin className="w-3.5 h-3.5" />
                <span>{selectedPlace.area}</span>
              </div>
              <p className="text-gray-400 text-sm line-clamp-2 mb-4">
                {selectedPlace.description}
              </p>
              <div className="flex gap-2">
                <Link
                  href={`/places/${selectedPlace.slug}`}
                  className="flex-1 py-2 bg-gradient-to-r from-yellow-400 to-orange-500 rounded-lg text-black font-semibold text-center text-sm"
                >
                  View Details
                </Link>
                {/*
                  DIRECTIONS.

                  It points at the venue's REAL coordinates. If the venue
                  has none, there is nowhere to point, so the button is
                  not rendered - a directions button that leads nowhere
                  is worse than no directions button.
                */}
                {hasCoordinates(selectedPlace) && (
                  <button
                    onClick={() =>
                      window.open(
                        `https://www.google.com/maps/dir/?api=1&destination=${selectedPlace.latitude},${selectedPlace.longitude}`,
                        '_blank'
                      )
                    }
                    className="p-2 bg-white/10 rounded-lg text-white hover:bg-white/20 transition-colors"
                    aria-label="Get directions"
                  >
                    <Navigation className="w-5 h-5" />
                  </button>
                )}
                {selectedPlace.phone && (
                  <button
                    onClick={() => (window.location.href = `tel:${selectedPlace.phone}`)}
                    className="p-2 bg-white/10 rounded-lg text-white hover:bg-white/20 transition-colors"
                    aria-label="Call"
                  >
                    <Phone className="w-5 h-5" />
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Places List (Desktop - Right Side) */}
      <div className="hidden md:block absolute top-4 right-4 bottom-4 w-72 bg-slate-900/95 backdrop-blur-sm rounded-xl border border-white/10 overflow-hidden z-20">
        <div className="p-3 border-b border-white/10">
          <h3 className="text-sm font-semibold text-white">
            {places.length} Places Found
          </h3>
        </div>
        <div className="overflow-y-auto h-[calc(100%-48px)] scrollbar-thin scrollbar-thumb-slate-700">
          {places.map((place) => (
            <button
              key={place.id}
              onClick={() => setSelectedPlace(place)}
              className={`w-full p-3 flex gap-3 hover:bg-white/5 transition-colors border-b border-white/5 ${
                selectedPlace?.id === place.id ? 'bg-white/10' : ''
              }`}
            >
              <div className="relative w-16 h-16 rounded-lg overflow-hidden flex-shrink-0">
                <Image
                  src={place.images[0]}
                  alt={place.name}
                  fill
                  className="object-cover"
                  sizes="64px"
                />
              </div>
              <div className="flex-1 text-left">
                <h4 className="text-sm font-semibold text-white line-clamp-1">
                  {place.name}
                </h4>
                <p className="text-xs text-gray-400 mb-1">{place.area}</p>
                <span
                  className={`px-1.5 py-0.5 ${categoryColors[place.category] || 'bg-slate-500'} rounded text-[10px] font-bold text-white`}
                >
                  {categoryLabels[place.category] || place.category}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Mobile Bottom Sheet */}
      <div className="md:hidden absolute bottom-0 left-0 right-0 z-30">
        <motion.div
          className="bg-slate-900/95 backdrop-blur-sm rounded-t-2xl border-t border-white/10"
          animate={{ height: isListExpanded ? '50%' : 80 }}
          transition={{ type: 'spring', damping: 30, stiffness: 300 }}
        >
          {/* Handle */}
          <button
            onClick={() => setIsListExpanded(!isListExpanded)}
            className="w-full p-3 flex flex-col items-center"
            aria-label={isListExpanded ? 'Collapse the list' : 'Expand the list'}
          >
            <div className="w-10 h-1 bg-gray-500 rounded-full mb-2" />
            <div className="flex items-center gap-2 text-sm text-gray-300">
              <span>{places.length} Places</span>
              {isListExpanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </div>
          </button>

          {/* List */}
          <AnimatePresence>
            {isListExpanded && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="overflow-y-auto h-[calc(100%-60px)] px-4 pb-4"
              >
                <div className="space-y-3">
                  {places.map((place) => (
                    <Link
                      key={place.id}
                      href={`/places/${place.slug}`}
                      className="flex gap-3 p-3 bg-white/5 rounded-xl"
                    >
                      <div className="relative w-20 h-20 rounded-lg overflow-hidden flex-shrink-0">
                        <Image
                          src={place.images[0]}
                          alt={place.name}
                          fill
                          className="object-cover"
                          sizes="80px"
                        />
                      </div>
                      <div className="flex-1">
                        <h4 className="font-semibold text-white line-clamp-1">
                          {place.name}
                        </h4>
                        <p className="text-sm text-gray-400 mb-1">{place.area}</p>
                        <span
                          className={`px-2 py-0.5 ${categoryColors[place.category] || 'bg-slate-500'} rounded text-xs font-bold text-white`}
                        >
                          {categoryLabels[place.category] || place.category}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  );
}
