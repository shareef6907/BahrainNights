'use client';

import Script from 'next/script';
import { useCallback } from 'react';
import {
  getEatAppReservationUrl,
  isEatAppBookingUrl,
  triggerEatAppWidget,
} from '@/lib/eatapp';

/**
 * THE EAT APP BOOKING BUTTON.
 *
 * ONE component, used by BOTH the desktop action bar and the mobile
 * bottom bar, so the logic is not duplicated and the two cannot drift.
 *
 * WHAT IT DOES
 *
 * 1. Loads Eat App's widget script - and ONLY on a venue page whose
 *    venue books through Eat App. Never on /places, the homepage,
 *    cinema, events, or a venue with no Eat App link. This site is
 *    being optimised for Google, and a third-party script sitewide is
 *    a real cost.
 *
 * 2. Renders a real <a> whose href is the REAL reservation URL.
 *
 * 3. On click, hands the click to Eat App's global - but ONLY if that
 *    global exists.
 *
 * THE FALLBACK IS THE POINT
 *
 * The click does NOT call preventDefault. Eat App's own function
 * decides whether to prevent the default and open the popup. If the
 * script failed to load, was blocked by an ad blocker, or the global
 * is undefined, the click falls through and NAVIGATES TO THE HREF -
 * which is a working reservation page.
 *
 * A booking that leaves the site is acceptable. A Book Table button
 * that does nothing is not, and there are live paying venues on these
 * pages.
 *
 * The script is loaded with strategy="lazyOnload", so it is fetched
 * after the page has loaded and does not compete with the page's own
 * content for bandwidth.
 */

/**
 * Eat App's widget script, verbatim from their dashboard.
 */
export const EATAPP_WIDGET_SRC =
  'https://d183cnjuwjcs99.cloudfront.net/assets/widget/widget-iframe.min.js';

interface EatAppBookingButtonProps {
  /** The venue's booking_url, straight from the database. */
  bookingUrl: string | null | undefined;
  /** The visible label. */
  children: React.ReactNode;
  /** The classes for the rendered anchor. */
  className?: string;
  /** Extra props for the anchor. */
  [key: string]: unknown;
}

export default function EatAppBookingButton({
  bookingUrl,
  children,
  ...rest
}: EatAppBookingButtonProps) {
  const isEatApp = isEatAppBookingUrl(bookingUrl);
  const reservationUrl = isEatApp ? getEatAppReservationUrl(bookingUrl) : null;

  /*
   * THE TRIGGER.
   *
   * `e.currentTarget` is the anchor, which is what Eat App's
   * `apply(this, arguments)` expects - `this` is the element the
   * widget positions itself against.
   */
  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!isEatApp) return;

      // The widget decides whether to prevent the default. We do not.
      triggerEatAppWidget(e.currentTarget, e);
    },
    [isEatApp]
  );

  /*
   * NOT AN EAT APP VENUE.
   *
   * The button is exactly what it was before this existed: a plain
   * link to the booking URL, opening in a new tab.
   */
  if (!isEatApp || !reservationUrl) {
    return (
      <a
        href={bookingUrl || '#'}
        target="_blank"
        rel="noopener noreferrer"
        {...rest}
      >
        {children}
      </a>
    );
  }

  return (
    <>
      {/*
        THE SCRIPT - ONLY ON AN EAT APP VENUE PAGE.

        `onLoad` and `onReady` both fire for `lazyOnload` when the
        script arrives, and the widget needs the global to exist
        before the first click. The strategy means it is fetched
        after the page has loaded, so it never blocks the page.
      */}
      <Script
        src={EATAPP_WIDGET_SRC}
        strategy="lazyOnload"
        id="eatapp-widget-script"
      />

      <a
        href={reservationUrl}
        onClick={handleClick}
        target="_blank"
        rel="noopener noreferrer"
        {...rest}
      >
        {children}
      </a>
    </>
  );
}
