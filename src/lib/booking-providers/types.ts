/**
 * THE BOOKING PROVIDER INTERFACE.
 *
 * A venue's `booking_url` can point at a third-party booking system.
 * They differ in SHAPE, not just in URL:
 *
 *   EAT APP    — the script defines a global `eatapp_ShowWidget`, and
 *                you call it from the button's click handler.
 *   SEVENROOMS — the script is `sevenrooms.com/reservations/embed.js`,
 *                and you call `SevenroomsWidget.init({ venueId,
 *                triggerId, type })`, which binds itself to an element
 *                you give an id to.
 *   RESY, OPENTABLE, ZENCHEF — other shapes again.
 *
 * So the abstraction has to support two modes:
 *
 *   'click'   — the provider is invoked FROM THE CLICK. It is given
 *                the element and the event, and it decides what to do.
 *
 *   'register' — the provider binds ITSELF to an element. It is called
 *                once, after the script has loaded and the element is
 *                mounted, with an id it can bind to.
 *
 * ONE INTERFACE, MANY PROVIDERS.
 *
 * Adding SevenRooms later means writing `sevenrooms.ts` and adding one
 * entry to the registry. Nothing else changes - the button, the
 * action bar, the mobile bar and the fallback rule all go through the
 * registry and do not know what any provider is.
 */

/** HOW THE PROVIDER IS WIRED TO THE BUTTON. */
export type BookingProviderMode = 'click' | 'register';

/**
 * WHAT THE PROVIDER NEEDS TO DO ITS JOB.
 *
 * Some providers need more than the URL - SevenRooms needs a venue id
 * and a trigger id - so the configuration is open. It comes from the
 * URL or from a future per-venue mapping; it is never invented.
 */
export interface BookingProviderConfig {
  /** The venue's booking_url, exactly as it is in the database. */
  readonly bookingUrl: string;
  /** The venue's slug. It is what a trigger id is built from. */
  readonly venueSlug?: string;
  /**
   * Our attribution source.
   *
   * See `buildUrl` on the provider - each one handles it differently,
   * because each one records it differently.
   */
  readonly source: string;
  /** Anything a provider needs beyond the URL. */
  readonly extra?: Readonly<Record<string, string>>;
}

/**
 * A BOOKING PROVIDER.
 *
 * Every field is required except the two handlers, because a provider
 * is either a click provider or a register provider and cannot be
 * both meaningfully.
 */
export interface BookingProvider {
  /** The provider's stable id, used in the registry and in logs. */
  readonly id: string;
  /** The name a human would recognise. Used in error messages. */
  readonly name: string;
  /**
   * DOES THIS URL BELONG TO THIS PROVIDER?
   *
   * This is the detection. It must be a hostname/path test, not a
   * string match on the whole URL, so it is not fooled by a path
   * segment that merely contains the provider's name.
   */
  readonly match: (url: string) => boolean;
  /** The third-party script, loaded only when this provider is used. */
  readonly scriptSrc: string;
  /** How the provider is wired to the button. */
  readonly mode: BookingProviderMode;
  /**
   * THE CLICK HANDLER - for a 'click' provider.
   *
   * It is given the element and the event, and it decides what to do.
   * It returns true when the provider took the click, and false when
   * it did not - which is what makes the fallback work.
   */
  readonly onClick?: (
    element: HTMLElement,
    event: React.MouseEvent<HTMLElement>,
    config: BookingProviderConfig
  ) => boolean;
  /**
   * THE REGISTRATION - for a 'register' provider.
   *
   * It is called once, after the script has loaded and the element is
   * mounted, with the element it should bind itself to.
   */
  readonly register?: (
    element: HTMLElement,
    config: BookingProviderConfig
  ) => void;
  /**
   * THE URL THE BUTTON CARRIES.
   *
   * The attribution is handled per provider, because each provider
   * records it differently and each has its own rules about an
   * existing source.
   */
  readonly buildUrl: (url: string, config: BookingProviderConfig) => string;
  /**
   * IS THE PROVIDER READY?
   *
   * For a 'click' provider this is "does the global exist". For a
   * 'register' provider it is "has the script loaded". Either way, if
   * this is false the click falls through to the href.
   */
  readonly isReady?: () => boolean;
}
