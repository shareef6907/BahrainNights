'use client';

import React, { useEffect } from 'react';

/**
 * THE ERROR BOUNDARY FOR THE INTERNATIONAL LIST.
 *
 * WHAT THIS IS FOR
 *
 * A client-side exception in the filtered list blanks the whole page:
 * "Application error: a client-side exception has occurred". On a
 * phone, with a page a client is paying for, that is the worst thing
 * that can happen - and the visitor has no way to recover except a
 * reload.
 *
 * So the list is wrapped in a boundary. One bad row cannot take the
 * page down; the visitor gets the rest of the page and a way to try
 * again.
 *
 * BUT IT MUST NOT SWALLOW THE ERROR.
 *
 * A boundary that catches an error and renders a quiet fallback
 * turns a VISIBLE crash into a SILENTLY BROKEN FILTER - and a silent
 * break is much harder to find than a loud one. It looks like a
 * design decision, not a defect. Nobody reports it, and it is still
 * broken in six months.
 *
 * So the caught error is LOGGED with everything needed to identify it
 * in production:
 *
 *   - the error itself, with its stack
 *   - the Next.js digest, which is the handle on the server-side
 *     render of the same error
 *   - the component stack, when React provides it
 *   - the route the visitor was on
 *   - a message that says plainly that this is an uncaught error and
 *     not a designed empty state
 *
 * `console.error` is what this codebase logs with - there is no
 * logging library in the dependencies, and adding one is not a
 * decision to make inside a fix.
 *
 * IT IS ALSO REPORTED TO THE SERVER.
 *
 * A client-side error only exists in the visitor's browser, so
 * `console.error` is the only place it is recorded unless it is sent
 * somewhere. The same information is POSTed to an internal endpoint
 * that records it server-side, so a crash on an iPhone is visible in
 * the server logs and not only in the device's console - which nobody
 * can read after the fact.
 *
 * The endpoint is best-effort: a failure to report must never turn
 * into a second failure on the page.
 */

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** What to call this region, for the log. */
  readonly name: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  digest: string | null;
}

export default class InternationalListErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    digest: null,
  };

  static getDerivedStateFromError(error: Error, digest: string | null): ErrorBoundaryState {
    return { hasError: true, error, digest };
  }

  componentDidCatch(error: Error, errorInfo: { componentStack?: string | null }) {
    /*
     * THE LOG.
     *
     * Everything needed to identify this in production, in one
     * console.error, so it lands in the platform logs with everything
     * else.
     */
    console.error(
      '[InternationalListErrorBoundary] An uncaught error was caught in the international events list.',
      {
        theName: this.props.name,
        theMessage: error?.message,
        theStack: error?.stack,
        theComponentStack: errorInfo?.componentStack ?? null,
        theNextDigest: this.state.digest,
        theRoute: typeof window !== 'undefined' ? window.location?.href : null,
        theUserAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
        theTime: new Date().toISOString(),
      }
    );

    /*
     * AND TO THE SERVER.
     *
     * Best effort. A failure to report must not become a second
     * failure on the page.
     */
    if (typeof window !== 'undefined' && window.fetch) {
      try {
        void window
          .fetch('/api/client-errors', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              theBoundary: this.props.name,
              theMessage: error?.message ?? null,
              theStack: error?.stack ?? null,
              theComponentStack: errorInfo?.componentStack ?? null,
              theDigest: this.state.digest,
              theRoute: window.location?.href ?? null,
              theUserAgent: navigator.userAgent ?? null,
            }),
            keepalive: true,
          })
          .catch(() => {
            /* a failed report is not a failed page */
          });
      } catch {
        /* a failed report is not a failed page */
      }
    }
  }

  reset = () => {
    this.setState({ hasError: false, error: null, digest: null });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    /*
     * THE FALLBACK.
     *
     * It says plainly that something went wrong and offers a way
     * forward. It does NOT pretend to be an empty state - an empty
     * state says "there is nothing here", and that is a different
     * claim from "this broke".
     */
    return (
      <div className="bg-slate-900/60 border border-red-500/30 rounded-2xl p-8 text-center">
        <div className="text-4xl mb-3" aria-hidden="true">
          ⚠️
        </div>
        <h3 className="text-lg font-bold text-white mb-2">
          We could not load these events
        </h3>
        <p className="text-sm text-gray-400 mb-5 max-w-md mx-auto">
          Something went wrong with this list. The error has been logged.
          You can try again, or browse the events by country.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={this.reset}
            className="px-5 py-2.5 bg-gradient-to-r from-purple-500 to-blue-500 hover:from-purple-600 hover:to-blue-600 transition-colors rounded-lg text-white text-sm font-medium"
          >
            Try again
          </button>
          <a
            href="/international"
            className="px-5 py-2.5 bg-white/10 hover:bg-white/20 transition-colors rounded-lg text-white text-sm font-medium"
          >
            All international events
          </a>
        </div>
        {this.state.digest && (
          <p className="mt-5 text-xs text-gray-600">
            Reference: {this.state.digest}
          </p>
        )}
      </div>
    );
  }
}
