/**
 * Shared ambient typings for the booking providers.
 *
 * Declared once, globally, so that every adapter agrees on the shape
 * of the globals the third-party scripts define. Two separate
 * `declare global` blocks with different shapes are a compile error
 * (TS2687 / TS2717).
 *
 * THE SHAPES COME FROM EACH PROVIDER'S OWN DOCUMENTATION.
 *
 * Eat App defines a global function, called from the click handler:
 *
 *     <script type="text/javascript"
 *       src="https://d183cnjuwjcs99.cloudfront.net/assets/widget/widget-iframe.min.js"
 *       async></script>
 *
 *     <a href="https://eatapp.co/reserve/bahrain-nights-826bea?source=iframe"
 *        onclick="eatapp_ShowWidget.apply(this, arguments)">BOOK TABLE</a>
 *
 * SevenRooms - NOT IMPLEMENTED YET, but its global is declared here so
 * that the adapter can be added without touching this file again:
 *
 *     SevenroomsWidget.init({ venueId, triggerId, type })
 *
 * A provider's global is OPTIONAL. The script is third-party: it can
 * fail to load, or be blocked by an ad blocker. Every caller MUST
 * check that the global exists before using it, and must fall through
 * to the href if it does not.
 */

/*
 * This file must be a MODULE for `declare global` to be legal - a
 * `declare global` block only works inside a module. The export below
 * is what makes it one; it is never imported at runtime.
 */
export const BOOKING_PROVIDER_TYPES_MARKER = true;

declare global {
  interface Window {
    /**
     * EAT APP'S ENTRY POINT.
     *
     * It is called with `apply`, so `this` is the anchor element and
     * the arguments are the click event and anything else the caller
     * passes.
     *
     * It reads `event.preventDefault()` and `event.currentTarget.href`,
     * so the event it is given must be a real native event with its
     * currentTarget set to the anchor.
     */
    eatapp_ShowWidget?: (
      this: HTMLElement,
      ...args: unknown[]
    ) => void;

    /**
     * SEVENROOMS' ENTRY POINT.
     *
     * Declared for completeness. There is no SevenRooms adapter yet,
     * and no SevenRooms venue to test one against - an untested
     * adapter is worse than none.
     */
    SevenroomsWidget?: {
      init: (options: {
        venueId?: string;
        triggerId?: string;
        type?: string;
      }) => void;
    };
  }
}
