'use client';

/**
 * THE HOMEPAGE'S LIVE EVENTS SECTION.
 *
 * The section that was removed on 3 December 2026 (commit 7ddc5771) and
 * restored on 10 December 2026. It renders the events that are running
 * RIGHT NOW, and - when nothing is running - the ones starting in the
 * next six hours.
 *
 * WHY IT IS A SEPARATE COMPONENT
 * ------------------------------
 *
 * The data is fetched on the SERVER (src/app/page.tsx) and passed in,
 * so the section is in the first paint. It must never flash in late,
 * and it must never render an empty box: the server decides whether
 * there is anything to show, and if there is nothing the section is
 * not rendered at all.
 *
 * THE TWO STATES
 * --------------
 *
 *   - LIVE NOW: the events running at this moment, each with a red
 *     pulsing LIVE badge.
 *   - STARTING SOON: when nothing is running, tonight's next events
 *     (the next six hours). No empty box, and no "LIVE" badge - these
 *     events have not started.
 *
 * THE POSTER
 * ----------
 *
 * `<PosterImage>` is the site's own poster component, and it renders a
 * designed fallback when there is no image. A blank poster is not an
 * option: a row of empty grey rectangles reads as a broken page.
 *
 * THE COUNTRY FLAG
 * ----------------
 *
 * The Bahrain flag comes from the shared registry, `src/lib/
 * country-flags.ts`, which stores the country CODE and derives the
 * emoji. A hand-typed flag is a hand-typed flag that can be wrong.
 *
 * THE TIMES
 * ---------
 *
 * The times are the OCCURRENCE's times, in Bahrain time, and they were
 * computed on the server by src/lib/events/live-events.ts. This
 * component does not do any date arithmetic - it renders what it is
 * given. That is deliberate: the rule lives in one place and is
 * tested in one place.
 */

import Image from 'next/image';
import Link from 'next/link';
import { Clock, MapPin, ChevronRight, Zap } from 'lucide-react';

import PosterImage from '@/components/cinema/PosterImage';
import { COUNTRY_FLAGS } from '@/lib/country-flags';
import { cardClickHandler } from '@/lib/crawlable-card';
import type { LiveEvent } from '@/lib/events/live-events';

interface LiveEventsSectionProps {
  /** The events running right now. */
  liveEvents: LiveEvent[];
  /** Tonight's next events, used when nothing is running. */
  startingSoonEvents: LiveEvent[];
  /**
   * OPEN THE EVENT MODAL.
   *
   * The SAME modal the "Upcoming Local Events" cards open - the one
   * already on the page - and the same click rule. There is no second
   * modal, and no parallel route.
   *
   * The card stays a real <a href="/events/<slug>">, so a modified
   * click, a middle click, or "open in a new tab" follows the link to
   * the event page, and a crawler reaches it. A plain click opens the
   * modal. That is `cardClickHandler`, and it is the shared helper the
   * other cards use - not a copy of it.
   */
  onEventClick?: (event: LiveEvent) => void;
}

export default function LiveEventsSection({
  liveEvents,
  startingSoonEvents,
  onEventClick,
}: LiveEventsSectionProps) {
  const isLive = liveEvents.length > 0;
  const events = isLive ? liveEvents : startingSoonEvents;

  /*
   * NO EVENTS AT ALL: RENDER NOTHING.
   *
   * Not an empty section, not a heading with nothing under it. A
   * heading with no cards is a gap in the page, and the brief is
   * explicit: hide the section cleanly.
   */
  if (!events.length) return null;

  const liveCount = liveEvents.length;

  return (
    <section
      className="px-4 mb-12 md:mb-24"
      data-testid="live-events-section"
      aria-labelledby="live-events-heading"
    >
      <div className="max-w-7xl mx-auto">
        {/* the heading */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <div className="relative">
              <Zap className="w-8 h-8 text-yellow-500" />
              {liveCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full animate-pulse" />
              )}
            </div>
            <div>
              <h2 id="live-events-heading" className="text-3xl md:text-5xl font-bold">
                {isLive ? 'Happening Now' : 'Starting Soon'}
              </h2>
              <p className="text-gray-400 text-sm mt-1">
                {isLive ? (
                  <span className="flex items-center gap-2">
                    <span className="inline-block w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                    {liveCount} event{liveCount > 1 ? 's' : ''} live right now
                  </span>
                ) : (
                  <>
                    <span className="inline-block w-2 h-2 bg-yellow-500 rounded-full mr-2" />
                    Tonight&rsquo;s next events
                  </>
                )}
              </p>
            </div>
          </div>
          <Link
            href="/events?filter=today"
            className="text-yellow-500 hover:text-yellow-400 flex items-center gap-2 transition-colors group"
          >
            <span className="hidden md:inline font-medium">View All Today</span>
            <ChevronRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>

        {/* the cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {events.map((event) => {
            const cardClassName = `group flex gap-4 p-4 rounded-2xl border transition-all duration-300 hover:scale-[1.02] w-full ${
              isLive
                ? 'bg-gradient-to-r from-red-500/20 to-orange-500/20 border-red-500/50'
                : 'bg-yellow-500/10 border-yellow-500/30'
            }`;

            return (
              <Link
                key={event.id}
                href={`/events/${event.slug}`}
                onClick={(e) =>
                  cardClickHandler(e, () => {
                    onEventClick?.(event);
                  })
                }
                className={cardClassName}
                data-testid="live-event-card"
              >
                {/* the poster */}
                <div className="relative w-24 h-24 flex-shrink-0 rounded-xl overflow-hidden bg-white/5">
                  <PosterImage
                    src={event.cover_url}
                    alt={event.title}
                    title={event.title}
                    width={96}
                    height={96}
                    className="w-full h-full"
                    imageClassName="object-cover group-hover:scale-110 transition-transform duration-300"
                    sizes="96px"
                  />
                  {isLive && (
                    <div className="absolute inset-0 bg-red-500/30 flex items-center justify-center">
                      <span className="bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full animate-pulse">
                        LIVE
                      </span>
                    </div>
                  )}
                </div>

                {/* the details */}
                <div className="flex-1 min-w-0">
                  <div
                    className={`inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-full mb-2 ${
                      isLive ? 'bg-red-500 text-white' : 'bg-yellow-500 text-black'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    {/*
                      THE TIME, AS ONE RANGE.

                      It used to be the start time in this badge, and
                      the END time on its own line below with an
                      identical clock icon and no label. A card reading
                      "16:00 ... 20:00" looks like two conflicting
                      start times. It is the start and the end.

                      So it is one range here, and the row below carries
                      the venue and the flag only.

                      The times themselves are NOT changed - they come
                      from the shared module and they are correct. This
                      is presentation only.
                    */}
                    {event.theStartTime}
                    {event.theEndTime ? ` – ${event.theEndTime}` : ''}
                  </div>

                  <h3 className="font-bold text-lg line-clamp-1 group-hover:text-yellow-500 transition-colors">
                    {event.title}
                  </h3>

                  <div className="flex items-center gap-4 mt-2 text-sm text-gray-400">
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      <span className="truncate max-w-[120px]">
                        {event.venue_name || 'TBA'}
                      </span>
                    </span>
                    {/* the Bahrain flag, from the shared registry */}
                    <span
                      className="flex items-center gap-1"
                      title="Bahrain"
                      aria-label="Bahrain"
                    >
                      <span aria-hidden="true">{COUNTRY_FLAGS.BH}</span>
                    </span>
                  </div>
                </div>

                <div className="hidden md:flex items-center">
                  <ChevronRight className="w-5 h-5 text-gray-400 group-hover:text-yellow-500 group-hover:translate-x-1 transition-all" />
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
