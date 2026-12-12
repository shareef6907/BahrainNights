/**
 * Email Service for BahrainNights.com
 * High-level email functions using AWS SES
 */

import { sendEmail, EmailResult, EmailOptions } from './ses';
import { logEmailResult, EmailTemplate } from './email-log';
import {
  venueRegistrationConfirmation,
  venueApprovalEmail,
  venueRejectionEmail,
  eventSubmissionConfirmation,
  eventApprovalEmail,
  eventRejectionEmail,
  passwordResetEmail,
  passwordChangedEmail,
  welcomeEmail,
  welcomeEmailText,
  contactFormNotification,
  contactFormConfirmation,
  type ContactFormData,
} from './email-templates';


/**
 * SEND, AND RECORD THE ATTEMPT.
 *
 * Every email the app sends goes through here, so every attempt lands in
 * the email_log table - who it was for, which template, whether it went,
 * and if not, why. Without this there is no way to tell whether a venue
 * has been emailed at all.
 *
 * The log write NEVER fails the send. If the audit table is missing the
 * email still goes out and the problem is printed loudly.
 */
async function sendLogged(
  options: EmailOptions,
  template: EmailTemplate,
  meta: { venue_id?: string | null; venue_slug?: string | null; trigger?: string | null } = {}
): Promise<EmailResult> {
  const result = await sendEmail(options);
  await logEmailResult({
    recipient: Array.isArray(options.to) ? options.to.join(', ') : options.to,
    template,
    success: result.success,
    messageId: result.messageId,
    error: result.error,
    ...meta,
  });
  return result;
}

/**
 * Send venue registration confirmation email
 */
export async function sendVenueRegistrationEmail(
  email: string,
  venueName: string
): Promise<EmailResult> {
  return sendLogged(
    {
      to: email,
      subject: `Registration Received - ${venueName}`,
      html: venueRegistrationConfirmation(venueName),
    },
    'venue_registration',
    { trigger: 'registration' }
  );
}

/**
 * Send venue approval notification email
 */
export async function sendVenueApprovalEmail(
  email: string,
  venueName: string,
  venueSlug: string
): Promise<EmailResult> {
  return sendLogged(
    {
      to: email,
      subject: `🎉 ${venueName} is now live on BahrainNights!`,
      html: venueApprovalEmail(venueName, venueSlug),
    },
    'venue_approval',
    { venue_slug: venueSlug, trigger: 'approval' }
  );
}

/**
 * Send venue rejection notification email
 */
export async function sendVenueRejectionEmail(
  email: string,
  venueName: string,
  reason: string
): Promise<EmailResult> {
  return sendLogged(
    {
      to: email,
      subject: `Update on your ${venueName} registration`,
      html: venueRejectionEmail(venueName, reason),
    },
    'venue_rejection',
    { trigger: 'rejection' }
  );
}

/**
 * Send event submission confirmation email (when venue submits an event)
 */
export async function sendEventSubmissionEmail(
  email: string,
  eventTitle: string,
  venueName: string
): Promise<EmailResult> {
  return sendLogged(
    {
      to: email,
      subject: `Event Submitted - ${eventTitle}`,
      html: eventSubmissionConfirmation(eventTitle, venueName),
    },
    'event_submission',
    { trigger: 'registration' }
  );
}

/**
 * Send event approval notification email
 */
export async function sendEventApprovalEmail(
  email: string,
  eventTitle: string,
  eventSlug: string,
  venueName: string
): Promise<EmailResult> {
  return sendLogged(
    {
      to: email,
      subject: `🎊 Your event "${eventTitle}" is now live!`,
      html: eventApprovalEmail(eventTitle, eventSlug, venueName),
    },
    'event_approval',
    { trigger: 'approval' }
  );
}

/**
 * Send event rejection notification email
 */
export async function sendEventRejectionEmail(
  email: string,
  eventTitle: string,
  venueName: string,
  reason: string
): Promise<EmailResult> {
  return sendLogged(
    {
      to: email,
      subject: `Update on your event "${eventTitle}"`,
      html: eventRejectionEmail(eventTitle, venueName, reason),
    },
    'event_rejection',
    { trigger: 'rejection' }
  );
}

/**
 * Send password reset email
 */
export async function sendPasswordResetEmail(
  email: string,
  resetToken: string,
  expiresIn: string = '1 hour'
): Promise<EmailResult> {
  return sendLogged(
    {
      to: email,
      subject: 'Reset Your BahrainNights Password',
      html: passwordResetEmail(resetToken, expiresIn),
    },
    'password_reset'
  );
}

/**
 * Send the WELCOME email to a venue.
 *
 * This goes out when a venue registration is APPROVED - not when the form is
 * submitted. A pending venue should not be welcomed to a platform it is not
 * on yet.
 */
export async function sendWelcomeEmail(
  email: string,
  venueName: string,
  venueSlug: string
): Promise<EmailResult> {
  return sendLogged(
    {
      to: email,
      subject: `Welcome to Bahrain Nights - ${venueName} is live`,
      html: welcomeEmail(venueName, venueSlug),
      text: welcomeEmailText(venueName, venueSlug),
    },
    'venue_welcome',
    { venue_slug: venueSlug, trigger: 'approval' }
  );
}

/**
 * Send password changed confirmation email
 */
export async function sendPasswordChangedEmail(
  email: string
): Promise<EmailResult> {
  return sendLogged(
    {
      to: email,
      subject: 'Your BahrainNights Password Has Been Changed',
      html: passwordChangedEmail(),
    },
    'password_changed'
  );
}

/**
 * Send a contact form enquiry to the BahrainNights team.
 * The visitor's address is set as Reply-To so hitting reply reaches them directly.
 */
export async function sendContactFormNotification(
  data: ContactFormData,
  recipient: string = process.env.CONTACT_FORM_RECIPIENT || 'sales@bahrainnights.com'
): Promise<EmailResult> {
  const subject = data.subject?.trim() || 'General enquiry';
  return sendLogged(
    {
      to: recipient,
      subject: `[BahrainNights] ${subject} — ${data.name}`,
      html: contactFormNotification(data),
      text: `New contact form enquiry\n\nName: ${data.name}\nEmail: ${data.email}\nSubject: ${subject}\n\nMessage:\n${data.message}`,
      replyTo: data.email,
    },
    'contact_notification'
  );
}

/**
 * Send the visitor a confirmation that their enquiry was delivered.
 */
export async function sendContactFormConfirmation(
  data: ContactFormData
): Promise<EmailResult> {
  const subject = data.subject?.trim() || 'your enquiry';
  return sendLogged(
    {
      to: data.email,
      subject: 'We received your message — BahrainNights',
      html: contactFormConfirmation(data),
      text: `Hi ${data.name},\n\nThanks for getting in touch about "${subject}". Your message has reached the BahrainNights team and we usually respond within one business day.\n\nIf it is urgent, call us on +973 3900 7750.\n\nBahrainNights.com`,
    },
    'contact_confirmation'
  );
}

// Re-export types and low-level function for custom emails
export { sendEmail, type EmailResult } from './ses';
