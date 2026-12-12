/**
 * Shared ambient typings for the Eat App popup widget.
 *
 * Declared once, globally, so that every component that triggers the
 * widget agrees on the shape of `window.eatapp_ShowWidget`. Two
 * separate `declare global` blocks with different shapes are a compile
 * error (TS2687 / TS2717).
 *
 * THE SHAPE COMES FROM EAT APP'S OWN DASHBOARD:
 *
 *     <script type="text/javascript"
 *       src="https://d183cnjuwjcs99.cloudfront.net/assets/widget/widget-iframe.min.js"
 *       async></script>
 *
 *     <a href="https://eatapp.co/reserve/bahrain-nights-826bea?source=iframe"
 *        onclick="eatapp_ShowWidget.apply(this, arguments)">BOOK TABLE</a>
 *
 * The script defines a GLOBAL function. It is called with `apply`, so
 * `this` is the anchor element and the arguments are the click event
 * and anything else the caller passes.
 */

/*
 * This file must be a MODULE for `declare global` to be legal - a
 * `declare global` block only works inside a module. The export below
 * is what makes it one; it is never imported at runtime.
 */
export const EATAPP_TYPES_MARKER = true;

declare global {
  interface Window {
    /**
     * The Eat App widget's entry point.
     *
     * It is defined by the third-party script, so it may not exist at
     * all - the script can fail to load, or be blocked by an ad
     * blocker. Every caller MUST check it exists before calling it.
     */
    eatapp_ShowWidget?: (
      this: HTMLElement,
      ...args: unknown[]
    ) => void;
  }
}
