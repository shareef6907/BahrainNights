/**
 * EAT APP - THE DETECTION, THE URL, AND THE POPUP TRIGGER.
 *
 * WHAT THIS IS
 *
 * A guest who taps "Book Table" on a venue that books through Eat App
 * currently LEAVES bahrainnights.com to finish the booking. The
 * booking itself works end to end - it lands in Eat App, the guest
 * gets a confirmation email, and the WhatsApp confirmation fires. All
 * of that is Eat App's and must not be touched.
 *
 * Eat App's "Popup installation" keeps the guest on our site while
 * the booking still goes to Eat App. That is what this module drives.
 *
 * DETECTION - NO DATABASE COLUMN
 *
 * A venue is an Eat App venue when its `booking_url` points at
 * eatapp.co/reserve/. That is tested against the URL, so v1 needs no
 * migration and no new column. If the test fails, the button behaves
 * exactly as it does today: a normal link.
 *
 * THE ATTRIBUTION - READ THIS
 *
 * Eat App stores the `source` parameter as `referrer_tag`. A source
 * value with NO matching referrer record is SILENTLY REWRITTEN TO
 * "web" - so the source has to be right, and it must not clobber a
 * source the venue already set.
 *
 * Our source comes from NEXT_PUBLIC_EATAPP_SOURCE, defaulting to
 * "bahrainnights". If the booking_url already carries a `source` or a
 * `utm_` parameter, ours is NOT added - the venue's own attribution
 * wins, because theirs is a referrer that exists and ours is not yet.
 *
 * The URL is built with URLSearchParams, never string concatenation,
 * so an existing query string is preserved and nothing is double
 * encoded.
 */

/**
 * The Eat App reservation host.
 *
 * `www.` is allowed, and both schemes, because the URL in the database
 * is not guaranteed to be written the same way every time.
 */
const EATAPP_RESERVE_PATH = '/reserve/';

const EATAPP_HOSTS = new Set(['eatapp.co', 'www.eatapp.co']);

/**
 * OUR SOURCE TAG.
 *
 * Overridable with NEXT_PUBLIC_EATAPP_SOURCE. It is a PUBLIC variable
 * because it is read on the client, where the script runs.
 */
export const EATAPP_SOURCE =
  process.env.NEXT_PUBLIC_EATAPP_SOURCE || 'bahrainnights';

/**
 * IS THIS A VENUE THAT BOOKS THROUGH EAT APP?
 *
 * Returns false for anything that is not a parseable URL, for a URL
 * on another host, and for a URL on eatapp.co that is not a
 * reservation link.
 */
export function isEatAppBookingUrl(bookingUrl: string | null | undefined): boolean {
  if (!bookingUrl) return false;

  let parsed: URL;
  try {
    parsed = new URL(bookingUrl);
  } catch {
    // Not a parseable URL. It cannot be an Eat App link.
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  if (!EATAPP_HOSTS.has(parsed.hostname.toLowerCase())) {
    return false;
  }

  return parsed.pathname.toLowerCase().startsWith(EATAPP_RESERVE_PATH);
}

/**
 * THE URL THE TRIGGER ANCHOR CARRIES.
 *
 * It is the REAL reservation URL, so if the widget script is missing,
 * blocked, or the global is undefined, the click still lands on a
 * working reservation page. That is the fallback, and it is why the
 * href is never faked.
 */
export function getEatAppReservationUrl(
  bookingUrl: string | null | undefined
): string | null {
  if (!isEatAppBookingUrl(bookingUrl)) return null;

  let parsed: URL;
  try {
    parsed = new URL(bookingUrl as string);
  } catch {
    return null;
  }

  /*
   * THE ATTRIBUTION.
   *
   * A venue's own `source` or `utm_` parameter wins. Eat App rewrites
   * a source it has no referrer record for, so replacing a working
   * referrer with ours would lose the venue's attribution. Ours is
   * only added when there is nothing to preserve.
   */
  const hasVenueAttribution = Array.from(parsed.searchParams.keys()).some(
    (key) => key === 'source' || key.startsWith('utm_')
  );

  if (!hasVenueAttribution) {
    parsed.searchParams.set('source', EATAPP_SOURCE);
  }

  return parsed.toString();
}

/**
 * IS THE EAT APP WIDGET AVAILABLE?
 *
 * The script is third-party. It can fail to load, be blocked by an ad
 * blocker, or be slow. The global is the only reliable signal.
 */
export function isEatAppWidgetAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.eatapp_ShowWidget === 'function'
  );
}

/**
 * THE TRIGGER.
 *
 * It calls Eat App's own function and lets EAT APP decide whether to
 * prevent the default. This function does NOT call preventDefault -
 * a booking that leaves the site is acceptable, a Book Table button
 * that does nothing is not, and there are live paying venues on these
 * pages.
 *
 * It returns true when the widget took the click, so a caller can
 * tell the difference.
 */
export function triggerEatAppWidget(
  element: HTMLElement,
  event: { nativeEvent?: Event } | undefined
): boolean {
  if (!isEatAppWidgetAvailable()) {
    // The script is not there. The click falls through to the href.
    return false;
  }

  /*
   * The global is captured in a local because TypeScript cannot narrow
   * an optional property across a function call.
   */
  const showWidget = window.eatapp_ShowWidget;
  if (typeof showWidget !== 'function') {
    return false;
  }

  /*
   * WHAT THE WIDGET ACTUALLY READS.
   *
   * Eat App's own function, from their script:
   *
   *     function eatapp_ShowWidget (event) {
   *       event.preventDefault();
   *       var url = event.currentTarget.href;
   *       ...
   *     }
   *
   * It reads TWO things: `preventDefault` and `currentTarget.href`.
   *
   * THE NATIVE EVENT ALONE DOES NOT WORK. A native event's
   * `currentTarget` is only set DURING dispatch. When the widget is
   * called from inside a React onClick handler, the native event's
   * currentTarget is ALREADY NULL - the browser cleared it when the
   * React handler returned. The widget then builds its iframe with
   * "undefined" as the URL. That was measured:
   *
   *     the iframe src property : http://localhost:3171/places/undefined
   *
   * And the React synthetic event alone does not work either: its own
   * `preventDefault` does not prevent the NATIVE default, so the
   * navigation is suppressed on React's side while the popup never
   * opens. The click does nothing at all.
   *
   * SO THE EVENT THE WIDGET GETS IS BUILT HERE: a real, native event
   * - so `preventDefault()` on it stops the browser navigating - with
   * its `currentTarget` set to the anchor, so the widget reads the
   * right URL.
   *
   * The native default IS prevented here, and only here, and only
   * when the widget has actually taken the click. That is the
   * opposite of the earlier rule, and the reason is now known rather
   * than guessed: the widget CANNOT be trusted to stop the
   * navigation itself, because the event it is given does not carry
   * a working currentTarget.
   *
   * If the widget is missing, blocked, or throws, nothing is
   * prevented and the click falls through to the href - a working
   * reservation page.
   */
  const nativeEvent = event?.nativeEvent;

  if (!nativeEvent) {
    // No native event - a programmatic call. The widget is called
    // with nothing, which it can cope with.
    try {
      showWidget.apply(element, []);
      return true;
    } catch (error) {
      console.error(
        '[eatapp] The Eat App widget threw when it was triggered. The click falls through to the reservation URL.',
        error
      );
      return false;
    }
  }

  /*
   * The currentTarget is set on the native event, so the widget reads
   * the anchor's href.
   */
  const eventWithTarget = nativeEvent as Event & {
    currentTarget: EventTarget | null;
  };
  Object.defineProperty(eventWithTarget, 'currentTarget', {
    value: element,
    configurable: true,
  });

  try {
    // The same call shape as Eat App's own dashboard markup:
    //   eatapp_ShowWidget.apply(this, arguments)
    showWidget.apply(element, [eventWithTarget]);

    /*
     * THE WIDGET TOOK THE CLICK, so the navigation is stopped HERE.
     *
     * This is the one place preventDefault is called, and it is only
     * reached when the widget exists and did not throw. Every other
     * path leaves the default alone, so the click falls through to
     * the href.
     */
    if (typeof eventWithTarget.preventDefault === 'function') {
      eventWithTarget.preventDefault();
    }
    return true;
  } catch (error) {
    // Eat App's own code threw. The click falls through to the href,
    // which is a working reservation page.
    console.error(
      '[eatapp] The Eat App widget threw when it was triggered. The click falls through to the reservation URL.',
      error
    );
    return false;
  }
}
