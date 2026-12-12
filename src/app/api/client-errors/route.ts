import { NextRequest, NextResponse } from 'next/server';

/**
 * THE CLIENT-ERROR REPORTER.
 *
 * A client-side exception exists ONLY in the visitor's browser. It
 * never reaches the server, so it never appears in the server logs,
 * and nobody can read the device's console after the fact.
 *
 * This endpoint is where a caught client error is recorded, so a crash
 * on an iPhone is visible in the server logs rather than only on a
 * device that no longer exists.
 *
 * WHAT IT RECORDS
 *
 *   - the message and the stack
 *   - the Next.js digest, which is the handle on the same error
 *   - the route the visitor was on
 *   - the user agent, which is how an iPhone is identified
 *   - the component stack, when React provides it
 *
 * WHAT IT DELIBERATELY DOES NOT DO
 *
 * It does not echo the body back to the client, and it does not
 * create a ticket, a user, a notification or anything else. It logs,
 * and it says that it logged.
 *
 * IT IS UNAUTHENTICATED ON PURPOSE
 *
 * A client-side error is reported by a browser that may or may not be
 * signed in - the international pages are public. So there is no
 * session to check. The endpoint accepts a small, bounded payload
 * from anyone and logs it. It returns no data about the site, so it
 * cannot be used to read anything.
 */

export const runtime = 'nodejs';

/** The most the endpoint will accept. Anything larger is refused. */
const MAX_BODY_BYTES = 16 * 1024;

export async function POST(request: NextRequest) {
  let payload: Record<string, unknown>;

  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: 'The report is too large.' },
        { status: 413 }
      );
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Invalid report.' }, { status: 400 });
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid report.' }, { status: 400 });
  }

  /*
   * THE LOG.
   *
   * This is the record. It says plainly that this is an UNCAUGHT
   * error, so it is never mistaken for a designed empty state in the
   * logs.
   */
  console.error(
    '[client-error] An uncaught client-side error was reported.',
    {
      theBoundary: payload.theBoundary ?? null,
      theMessage: payload.theMessage ?? null,
      theStack: payload.theStack ?? null,
      theComponentStack: payload.theComponentStack ?? null,
      theDigest: payload.theDigest ?? null,
      theRoute: payload.theRoute ?? null,
      theUserAgent: payload.theUserAgent ?? null,
      theReportedAt: new Date().toISOString(),
    }
  );

  /*
   * THE RESPONSE.
   *
   * It says what happened and nothing else - no reflection of the
   * body, no site data. There is nothing to learn from it.
   */
  return NextResponse.json({
    logged: true,
    theMessage: 'The error was logged.',
  });
}
