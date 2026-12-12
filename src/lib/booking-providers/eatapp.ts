import type { BookingProvider, BookingProviderConfig } from './types';

/**
 * THE EAT APP ADAPTER.
 *
 * Eat App's popup installation, from their dashboard:
 *
 *   <script type="text/javascript"
 *     src="https://d183cnjuwjcs99.cloudfront.net/assets/widget/widget-iframe.min.js"
 *     async></script>
 *
 *   <a href="https://eatapp.co/reserve/bahrain-nights-826bea?source=iframe"
 *      onclick="eatapp_ShowWidget.apply(this, arguments)">BOOK TABLE</a>
 *
 * So it is a 'click' provider: the script defines a global, and the
 * button's click handler calls it.
 *
 * WHAT THE WIDGET ACTUALLY READS
 *
 * Eat App's own function, read from their script:
 *
 *   function eatapp_ShowWidget (event) {
 *     event.preventDefault();
 *     var url = event.currentTarget.href;
 *     ...
 *   }
 *
 * TWO THINGS, and getting either wrong makes the button silently do
 * nothing.
 *
 * THE REACT SYNTHETIC EVENT DOES NOT WORK. Its `preventDefault` does
 * NOT prevent the NATIVE default, so the navigation is suppressed on
 * React's side while the popup never opens.
 *
 * THE NATIVE EVENT ALONE DOES NOT WORK. A native event's
 * `currentTarget` is only set DURING dispatch, and by the time the
 * widget is called from inside a React handler the browser has already
 * cleared it. The widget then builds its iframe with "undefined" as
 * the URL. That was measured:
 *
 *   the iframe src property : http://localhost:3171/places/undefined
 *
 * SO THE EVENT THE WIDGET GETS IS BUILT HERE: a real NATIVE event -
 * so `preventDefault()` on it stops the browser navigating - with its
 * `currentTarget` set to the anchor, so the widget reads the right
 * URL.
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

export const eatappProvider: BookingProvider = {
  id: 'eatapp',
  name: 'Eat App',

  match(url: string): boolean {
    if (!url) return false;

    let parsed: URL;
    try {
      parsed = new URL(url);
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
  },

  scriptSrc:
    'https://d183cnjuwjcs99.cloudfront.net/assets/widget/widget-iframe.min.js',

  mode: 'click',

  isReady(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.eatapp_ShowWidget === 'function'
    );
  },

  onClick(
    element: HTMLElement,
    event: React.MouseEvent<HTMLElement>,
    _config: BookingProviderConfig
  ): boolean {
    if (typeof window === 'undefined') return false;

    /*
     * The global is captured in a local because TypeScript cannot
     * narrow an optional property across a function call.
     */
    const showWidget = window.eatapp_ShowWidget;
    if (typeof showWidget !== 'function') {
      // The script is not there. The click falls through to the href.
      return false;
    }

    const nativeEvent = event.nativeEvent;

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
  },

  buildUrl(url: string, config: BookingProviderConfig): string {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return url;
    }

    /*
     * THE ATTRIBUTION.
     *
     * Eat App stores the `source` parameter as `referrer_tag`. A
     * source value with NO matching referrer record is SILENTLY
     * REWRITTEN TO "web" - so the source has to be right, and it must
     * not clobber a source the venue already set.
     *
     * A venue's own `source` or `utm_` parameter wins. Ours is only
     * added when there is nothing to preserve.
     */
    const hasVenueAttribution = Array.from(parsed.searchParams.keys()).some(
      (key) => key === 'source' || key.startsWith('utm_')
    );

    if (!hasVenueAttribution) {
      parsed.searchParams.set('source', config.source || EATAPP_SOURCE);
    }

    return parsed.toString();
  },
};
