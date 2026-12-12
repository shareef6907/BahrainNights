'use client';

import Script from 'next/script';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildBookingUrl,
  buildProviderConfig,
  detectProvider,
} from '@/lib/booking-providers';
import type { BookingProvider } from '@/lib/booking-providers';

/**
 * THE BOOK TABLE BUTTON.
 *
 * ONE component, used by BOTH the desktop action bar and the mobile
 * bottom bar, so the logic is not duplicated and the two cannot drift.
 *
 * IT DOES NOT KNOW WHAT ANY PROVIDER IS.
 *
 * It asks the registry which provider a booking URL belongs to, and
 * then does what that provider says. Eat App today; SevenRooms, Resy,
 * OpenTable and Zenchef later, each one an adapter and a registry
 * entry, with nothing else changing.
 *
 * WHAT IT DOES
 *
 * 1. Loads the provider's script - and ONLY on a venue page whose
 *    venue books through that provider. Never on /places, the
 *    homepage, cinema, events, or a venue with no such link. This site
 *    is being optimised for Google, and a third-party script sitewide
 *    is a real cost.
 *
 * 2. Renders a real <a> whose href is the REAL reservation URL.
 *
 * 3. On click, hands the click to the provider - but ONLY if the
 *    provider is ready.
 *
 * THE FALLBACK IS THE POINT
 *
 * If the script failed to load, was blocked by an ad blocker, or the
 * provider's hook is unavailable, the click MUST fall through and
 * NAVIGATE TO THE HREF - which is a working reservation page.
 *
 * A booking that leaves the site is acceptable. A Book Table button
 * that does nothing is not, and there are live paying venues on these
 * pages.
 *
 * The script is loaded with strategy="lazyOnload", so it is fetched
 * after the page has loaded and does not compete with the page's own
 * content for bandwidth.
 */

interface BookTableButtonProps {
  /** The venue's booking_url, straight from the database. */
  bookingUrl: string | null | undefined;
  /** The venue's slug. Some providers need it for a trigger id. */
  venueSlug?: string;
  /** The visible label. */
  children: React.ReactNode;
  /** The classes for the rendered anchor. */
  className?: string;
  /** Extra props for the anchor. */
  [key: string]: unknown;
}

export default function BookTableButton({
  bookingUrl,
  venueSlug,
  children,
  ...rest
}: BookTableButtonProps) {
  const provider = detectProvider(bookingUrl);
  const isProvider = provider !== null;

  /*
   * THE URL.
   *
   * The provider's own attribution handling. The real reservation URL,
   * never a faked one.
   */
  const theUrl = provider
    ? buildBookingUrl(provider, bookingUrl as string, venueSlug)
    : bookingUrl;

  /*
   * THE SCRIPT.
   *
   * It is loaded only when there is a provider. `lazyOnload` means it
   * is fetched after the page has loaded.
   */
  const [theScriptLoaded, setTheScriptLoaded] = useState(false);

  /*
   * THE TRIGGER ELEMENT.
   *
   * A 'register' provider binds itself to an element, and it needs
   * that element to be MOUNTED and to have an id. The ref and the
   * state below are what give it both.
   */
  const theTriggerRef = useRef<HTMLAnchorElement | null>(null);
  const [theTriggerId] = useState(
    () => `booking-trigger-${venueSlug || 'venue'}-${Math.random().toString(36).slice(2, 9)}`
  );

  /*
   * THE CLICK.
   *
   * `e.currentTarget` is the anchor, which is what a 'click' provider
   * is given - Eat App's widget positions itself against it.
   */
  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!provider) return;

      if (provider.mode === 'click' && provider.onClick) {
        // The provider decides whether the click is taken. If it is
        // not, the click falls through to the href.
        provider.onClick(
          e.currentTarget,
          e,
          buildProviderConfig(bookingUrl as string, venueSlug)
        );
        return;
      }

      if (provider.mode === 'register') {
        /*
         * A 'register' provider has already bound itself. There is
         * nothing to do on click, and the click MUST fall through to
         * the href - the provider's own binding handles the popup.
         */
      }
    },
    [provider, bookingUrl, venueSlug]
  );

  /*
   * THE REGISTRATION.
   *
   * For a 'register' provider: once the script has loaded AND the
   * element is mounted, the provider is given the element to bind
   * itself to.
   */
  useEffect(() => {
    if (!provider || provider.mode !== 'register') return;
    if (!provider.register) return;
    if (!theScriptLoaded) return;
    if (!theTriggerRef.current) return;

    provider.register(
      theTriggerRef.current,
      buildProviderConfig(bookingUrl as string, venueSlug)
    );
  }, [provider, theScriptLoaded, bookingUrl, venueSlug]);

  /*
   * NOT A PROVIDER VENUE.
   *
   * The button is exactly what it was before any of this existed: a
   * plain link to the booking URL, opening in a new tab.
   */
  if (!provider || !isProvider || !theUrl) {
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
        THE SCRIPT - ONLY ON A PROVIDER VENUE PAGE.

        It is behind the early return above, so a venue with no such
        link never loads it.
      */}
      <Script
        src={provider.scriptSrc}
        strategy="lazyOnload"
        id={`booking-provider-script-${provider.id}`}
        onLoad={() => setTheScriptLoaded(true)}
        onReady={() => setTheScriptLoaded(true)}
      />

      <a
        id={theTriggerId}
        ref={theTriggerRef}
        href={theUrl}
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
