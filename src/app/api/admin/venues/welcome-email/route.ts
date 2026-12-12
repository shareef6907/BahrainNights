/**
 * THE WELCOME EMAIL - the list, and the send.
 *
 * GET  -> which venues have received their welcome email, and which have
 *         not. This is the backfill list.
 * POST -> send the welcome email to ONE SELECTED venue.
 *
 * IT IS DELIBERATELY ONE VENUE AT A TIME.
 *
 * There is no "send to all" button here, and no bulk endpoint. Sending a
 * welcome email to a real business is a one-to-one act, and a bulk button
 * makes it easy to send to the wrong people. Shareef decides which venue
 * gets one and when; this route does exactly what it is asked and nothing
 * more.
 *
 * The caller must confirm by sending the exact recipient address back in
 * `confirmRecipient`. If it does not match the venue's address, the request
 * is refused. That is the confirmation step: you cannot fire this at a
 * venue without naming who it is going to.
 *
 * EVERY attempt is written to the email_log table, so this list can show
 * which venues have and have not received their welcome email.
 */

import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/auth';
import { getVenueById } from '@/lib/db/venues';
import { sendWelcomeEmail } from '@/lib/email';
import { logEmailResult } from '@/lib/email-log';
import { supabaseAdmin } from '@/lib/supabase';
import { cookies } from 'next/headers';

interface VenueRow {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  status: string;
}

/**
 * THE LIST: which venues have received their welcome email.
 */
export async function GET(request: NextRequest) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth_token')?.value;

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await verifyToken(token);
    if (!user || user.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    // The venues.
    const { data: venues, error: venueError } = await supabaseAdmin
      .from('venues')
      .select('id, name, slug, email, status')
      .in('status', ['approved', 'pending'])
      .order('name', { ascending: true });

    if (venueError) {
      return NextResponse.json(
        { error: 'Failed to load venues', details: venueError.message },
        { status: 500 }
      );
    }

    // The welcome emails that have been attempted.
    const { data: logRows, error: logError } = await supabaseAdmin
      .from('email_log')
      .select('venue_slug, venue_id, status, error, sent_at, message_id, trigger, template')
      .in('template', ['venue_welcome', 'venue_welcome_manual']);

    if (logError) {
      // The table may simply not exist yet. Say so, rather than showing an
      // empty list that reads as "nobody has been emailed".
      return NextResponse.json(
        {
          error: 'The email_log table does not exist yet, so the welcome-email history cannot be shown.',
          details: logError.message,
          needsMigration: true,
          venues: [],
        },
        { status: 503 }
      );
    }

    // The latest attempt per venue.
    const latest = new Map<string, Record<string, unknown>>();
    for (const row of (logRows ?? []) as Record<string, unknown>[]) {
      const key = (row.venue_slug || row.venue_id || '') as string;
      if (!key) continue;
      const existing = latest.get(key);
      const at = new Date(row.sent_at as string).getTime();
      const existingAt = existing ? new Date(existing.sent_at as string).getTime() : 0;
      if (!existing || at > existingAt) {
        latest.set(key, row);
      }
    }

    const list = ((venues ?? []) as VenueRow[]).map((v) => {
      const attempt = latest.get(v.slug) ?? latest.get(v.id) ?? null;
      return {
        id: v.id,
        name: v.name,
        slug: v.slug,
        email: v.email,
        status: v.status,
        // 'sent' = the welcome email went. 'failed' = it was tried and did
        // not. 'not_sent' = never tried.
        welcomeStatus: !attempt ? 'not_sent' : attempt.status === 'sent' ? 'sent' : 'failed',
        welcomeSentAt: (attempt?.sent_at as string) ?? null,
        welcomeError: (attempt?.error as string) ?? null,
        welcomeTrigger: (attempt?.trigger as string) ?? null,
        welcomeMessageId: (attempt?.message_id as string) ?? null,
        // A venue with no email address can never be emailed.
        canSend: !!v.email,
      };
    });

    const summary = {
      total: list.length,
      sent: list.filter((v) => v.welcomeStatus === 'sent').length,
      failed: list.filter((v) => v.welcomeStatus === 'failed').length,
      notSent: list.filter((v) => v.welcomeStatus === 'not_sent').length,
      noEmailAddress: list.filter((v) => !v.email).length,
    };

    return NextResponse.json({ venues: list, summary });
  } catch (error) {
    console.error('Error loading the welcome email list:', error);
    return NextResponse.json(
      { error: 'Failed to load the welcome email list', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

/**
 * SEND THE WELCOME EMAIL TO A SELECTED VENUE.
 *
 * This is the backfill: existing venues that were approved before the
 * welcome email existed, and never got one.
 */
export async function POST(request: NextRequest) {
  try {
    // Admin only.
    const cookieStore = await cookies();
    const token = cookieStore.get('auth_token')?.value;

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await verifyToken(token);
    if (!user || user.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const body = await request.json();
    const { venueId, confirmRecipient } = body;

    if (!venueId || !confirmRecipient) {
      return NextResponse.json(
        {
          error:
            'venueId and confirmRecipient are required. confirmRecipient must be the exact address the email will go to.',
        },
        { status: 400 }
      );
    }

    const venue = await getVenueById(venueId);
    if (!venue) {
      return NextResponse.json({ error: 'Venue not found' }, { status: 404 });
    }

    if (!venue.email) {
      return NextResponse.json(
        { error: 'This venue has no email address on file, so there is nobody to send to.' },
        { status: 400 }
      );
    }

    // THE CONFIRMATION STEP.
    // The address typed by the admin must match the venue's address exactly.
    // No partial matches, no "starts with", no case-insensitive leniency -
    // an exact string compare, so the confirmation cannot be satisfied by
    // accident.
    if (confirmRecipient.trim() !== venue.email.trim()) {
      return NextResponse.json(
        {
          error: `Confirmation does not match. This venue's address is ${venue.email}. Nothing was sent.`,
          expected: venue.email,
        },
        { status: 400 }
      );
    }

    console.log(
      `[Admin] Sending the welcome email to ${venue.name} (${venue.slug}) at ${venue.email} - confirmed by the admin.`
    );

    const result = await sendWelcomeEmail(venue.email, venue.name, venue.slug);

    // Log it under the 'manual' trigger so the backfill list can tell a
    // backfilled welcome apart from one that went out at approval time.
    await logEmailResult({
      recipient: venue.email,
      template: 'venue_welcome_manual',
      success: result.success,
      messageId: result.messageId,
      error: result.error,
      venue_id: venue.id,
      venue_slug: venue.slug,
      trigger: 'manual',
    });

    console.log('[Admin] Welcome email (manual) result:', {
      venue: venue.slug,
      success: result.success,
      error: result.error,
    });

    return NextResponse.json({
      success: result.success,
      venue: { id: venue.id, name: venue.name, slug: venue.slug, email: venue.email },
      messageId: result.messageId,
      error: result.error,
    });
  } catch (error) {
    console.error('Error sending the manual welcome email:', error);
    return NextResponse.json(
      { error: 'Failed to send the welcome email', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
