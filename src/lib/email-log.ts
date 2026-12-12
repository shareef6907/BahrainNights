/**
 * THE EMAIL LOG.
 *
 * Every attempt to send an email to a venue is recorded here: who it was
 * for, which template, whether it went, and if not, why.
 *
 * WHY THIS EXISTS
 *
 * For a long time the only record of a venue email was a line in the Vercel
 * log that nobody reads. When delivery broke, there was no way to tell
 * WHICH venues were affected, WHEN it broke, or whether a given venue had
 * ever been emailed at all. This table is that record.
 *
 * It is also what the admin "welcome email" backfill list reads to show
 * which venues have and have not received their welcome email.
 *
 * The table is created by Shareef - see
 * docs/sql/2026-12-12-add-email-log-table.sql. Until it exists, writes fail
 * SOFTLY: the email itself is still sent, and the logging error is printed
 * loudly once. A missing audit table must never be the reason a venue does
 * not get its mail.
 */

import { supabaseAdmin } from './supabase';

export type EmailTemplate =
  | 'venue_registration'
  | 'venue_approval'
  | 'venue_rejection'
  | 'venue_welcome'
  | 'venue_welcome_manual'
  | 'event_submission'
  | 'event_approval'
  | 'event_rejection'
  | 'password_reset'
  | 'password_changed'
  | 'contact_notification'
  | 'contact_confirmation'
  | 'other';

export type EmailStatus = 'sent' | 'failed';

export interface EmailLogEntry {
  recipient: string;
  template: EmailTemplate;
  status: EmailStatus;
  error?: string | null;
  /** The venue this email was about, when there is one. */
  venue_id?: string | null;
  venue_slug?: string | null;
  /** The SES MessageId, when it went. */
  message_id?: string | null;
  /** What triggered it: 'registration', 'approval', 'rejection', 'manual'. */
  trigger?: string | null;
}

// Whether we have already complained about the missing table, so a broken
// table does not print an error on every single send.
let warnedAboutMissingTable = false;

/**
 * Record one email attempt.
 *
 * NEVER throws. A failure to write the audit row must not take down the
 * email that was being sent, and must not fail the request that triggered
 * it.
 */
export async function logEmailAttempt(entry: EmailLogEntry): Promise<void> {
  try {
    const { error } = await supabaseAdmin.from('email_log').insert({
      recipient: entry.recipient,
      template: entry.template,
      status: entry.status,
      error: entry.error ?? null,
      venue_id: entry.venue_id ?? null,
      venue_slug: entry.venue_slug ?? null,
      message_id: entry.message_id ?? null,
      trigger: entry.trigger ?? null,
      sent_at: new Date().toISOString(),
    } as never);

    if (error) {
      // The table may simply not exist yet - Shareef creates it.
      const missingTable = /relation .*email_log.* does not exist/i.test(error.message || '');
      if (missingTable && !warnedAboutMissingTable) {
        warnedAboutMissingTable = true;
        console.error(
          `❌ Email log write failed: the email_log table does not exist. ` +
            `Run docs/sql/2026-12-12-add-email-log-table.sql. (Further email_log warnings are suppressed.)`
        );
      } else if (!missingTable) {
        console.error('❌ Email log write failed:', error.message);
      }
    }
  } catch (e) {
    console.error('❌ Email log write threw (ignored):', e instanceof Error ? e.message : e);
  }
}

/**
 * Record a send attempt from an EmailResult.
 *
 * The success/failure comes from the result itself, so the log and the
 * email can never disagree about what happened.
 */
export async function logEmailResult(
  entry: Omit<EmailLogEntry, 'status'> & { success: boolean; messageId?: string; error?: string }
): Promise<void> {
  await logEmailAttempt({
    recipient: entry.recipient,
    template: entry.template,
    status: entry.success ? 'sent' : 'failed',
    error: entry.success ? null : entry.error ?? 'Unknown error',
    venue_id: entry.venue_id ?? null,
    venue_slug: entry.venue_slug ?? null,
    message_id: entry.messageId ?? null,
    trigger: entry.trigger ?? null,
  });
}
