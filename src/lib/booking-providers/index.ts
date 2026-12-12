import { eatappProvider } from './eatapp';
import type { BookingProvider, BookingProviderConfig } from './types';

/**
 * THE BOOKING PROVIDER REGISTRY.
 *
 * A venue's `booking_url` can point at any of several booking systems.
 * They differ in SHAPE, not just in URL, so the button goes through
 * this registry and does not know what any of them is.
 *
 * ADDING A PROVIDER LATER
 *
 * Write the adapter, then add one line to REGISTRY. Nothing else
 * changes - the button, the desktop action bar, the mobile bar and the
 * fallback rule all go through here.
 *
 * SEVENROOMS IS NOT IMPLEMENTED YET, AND THAT IS DELIBERATE.
 *
 * There is no SevenRooms venue to test against, and an untested
 * adapter is worse than no adapter: it would sit in the registry
 * looking available and being detected for URLs it cannot actually
 * serve. The interface is able to express it - 'register' mode is
 * exactly what SevenRooms needs - and it will be added when there is
 * a venue to test it with.
 */

/**
 * THE PROVIDERS.
 *
 * The order matters: the first provider whose `match` accepts the URL
 * wins. A provider must therefore be specific enough that it cannot
 * claim another provider's URL.
 */
export const REGISTRY: readonly BookingProvider[] = [eatappProvider];

/**
 * DETECT THE PROVIDER FOR A BOOKING URL.
 *
 * Returns null when the URL is not one of ours - and that is the
 * common case. The button then behaves exactly as it did before any
 * of this existed: a plain link to the booking URL.
 */
export function detectProvider(bookingUrl: string | null | undefined): BookingProvider | null {
  if (!bookingUrl) return null;

  for (const provider of REGISTRY) {
    try {
      if (provider.match(bookingUrl)) {
        return provider;
      }
    } catch (error) {
      // A provider's match must never take the button down. If it
      // throws, the provider is treated as not matching.
      console.error(
        `[booking] The "${provider.id}" provider's match threw. It is treated as not matching.`,
        error
      );
    }
  }

  return null;
}

/**
 * THE SOURCE WE ATTRIBUTE TO.
 *
 * A public variable, because it is read on the client. Each provider
 * decides what to do with it - some record it as `source`, some as a
 * query parameter, some ignore it.
 */
export const BOOKING_SOURCE =
  process.env.NEXT_PUBLIC_EATAPP_SOURCE || 'bahrainnights';

/**
 * BUILD THE CONFIGURATION FOR A PROVIDER.
 */
export function buildProviderConfig(
  bookingUrl: string,
  venueSlug?: string
): BookingProviderConfig {
  return {
    bookingUrl,
    venueSlug,
    source: BOOKING_SOURCE,
  };
}

/**
 * THE URL THE BUTTON CARRIES.
 *
 * It is the REAL reservation URL, with the provider's attribution
 * applied. It is never faked: if the widget is missing, blocked, or
 * the global is undefined, the click lands on this, which is a working
 * reservation page.
 */
export function buildBookingUrl(
  provider: BookingProvider,
  bookingUrl: string,
  venueSlug?: string
): string {
  try {
    return provider.buildUrl(bookingUrl, buildProviderConfig(bookingUrl, venueSlug));
  } catch (error) {
    console.error(
      `[booking] The "${provider.id}" provider's buildUrl threw. The original URL is used.`,
      error
    );
    return bookingUrl;
  }
}

export type { BookingProvider, BookingProviderConfig, BookingProviderMode } from './types';
export { eatappProvider } from './eatapp';
