/**
 * Email Templates for BahrainNights.com
 * Reusable, responsive HTML email templates
 */

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.bahrainnights.com';
const CURRENT_YEAR = new Date().getFullYear();

// Logo URL - own domain. The old S3 URL
// (bahrainnights-production.s3.me-south-1.amazonaws.com/processed/assets/logo-email.png)
// no longer resolves, so every email sent with this template shipped a broken logo.
// Regenerate with: node scripts/generate-og-images.js
const LOGO_URL = 'https://www.bahrainnights.com/logo-email.png';

// Brand colors
const COLORS = {
  primary: '#4f46e5',
  primaryDark: '#7c3aed',
  success: '#10b981',
  warning: '#f59e0b',
  error: '#ef4444',
  gray: {
    50: '#f9fafb',
    100: '#f4f4f5',
    200: '#e5e7eb',
    500: '#6b7280',
    700: '#374151',
    900: '#111827',
  },
};

/**
 * Base email layout wrapper
 */
function baseLayout(content: string): string {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>BahrainNights</title>
  <!--[if mso]>
  <style type="text/css">
    table {border-collapse: collapse;}
    .mso-button {padding: 14px 32px !important;}
  </style>
  <![endif]-->
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: ${COLORS.gray[100]}; -webkit-font-smoothing: antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: ${COLORS.gray[100]};">
    <tr>
      <td align="center" style="padding: 40px 20px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width: 600px; width: 100%;">
          <!-- Logo Header -->
          <tr>
            <td align="center" style="padding: 0 0 20px;">
              <a href="${SITE_URL}" style="text-decoration: none;">
                <img src="${LOGO_URL}" alt="BahrainNights" width="180" style="max-width: 180px; height: auto;" />
              </a>
            </td>
          </tr>
          ${content}
          <!-- Footer -->
          <tr>
            <td align="center" style="padding: 30px 20px;">
              <p style="margin: 0 0 10px; color: ${COLORS.gray[500]}; font-size: 12px;">
                &copy; ${CURRENT_YEAR} Bahrain Nights Premiera Live (CR 113587-1) • BahrainNights.com
              </p>
              <p style="margin: 0; color: ${COLORS.gray[500]}; font-size: 12px;">
                Your Nightlife. Our Spotlight.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}

/**
 * Header with gradient
 */
function gradientHeader(title: string, subtitle?: string, emoji?: string): string {
  return `
<tr>
  <td style="background: linear-gradient(135deg, ${COLORS.primary} 0%, ${COLORS.primaryDark} 100%); border-radius: 16px 16px 0 0; padding: 40px 30px; text-align: center;">
    ${emoji ? `<div style="font-size: 48px; margin-bottom: 16px;">${emoji}</div>` : ''}
    <h1 style="color: white; margin: 0; font-size: 28px; font-weight: 700; line-height: 1.3;">${title}</h1>
    ${subtitle ? `<p style="color: rgba(255,255,255,0.9); margin: 12px 0 0; font-size: 16px;">${subtitle}</p>` : ''}
  </td>
</tr>`;
}

/**
 * Simple header (non-gradient)
 */
function simpleHeader(title: string, backgroundColor: string = COLORS.gray[700]): string {
  return `
<tr>
  <td style="background-color: ${backgroundColor}; border-radius: 16px 16px 0 0; padding: 40px 30px; text-align: center;">
    <h1 style="color: white; margin: 0; font-size: 28px; font-weight: 700;">${title}</h1>
  </td>
</tr>`;
}

/**
 * Content body
 */
function contentBody(content: string): string {
  return `
<tr>
  <td style="background: white; border-radius: 0 0 16px 16px; padding: 40px 30px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
    ${content}
  </td>
</tr>`;
}

/**
 * Primary button
 */
function primaryButton(text: string, url: string): string {
  return `
<table role="presentation" cellpadding="0" cellspacing="0" style="margin: 30px auto;">
  <tr>
    <td style="background: linear-gradient(135deg, ${COLORS.primary} 0%, ${COLORS.primaryDark} 100%); border-radius: 8px;">
      <a href="${url}" target="_blank" class="mso-button" style="display: inline-block; color: white; text-decoration: none; padding: 14px 32px; font-weight: 600; font-size: 16px;">
        ${text}
      </a>
    </td>
  </tr>
</table>`;
}

/**
 * Secondary button
 */
function secondaryButton(text: string, url: string): string {
  return `
<table role="presentation" cellpadding="0" cellspacing="0" style="margin: 30px auto;">
  <tr>
    <td style="background-color: ${COLORS.gray[700]}; border-radius: 8px;">
      <a href="${url}" target="_blank" class="mso-button" style="display: inline-block; color: white; text-decoration: none; padding: 14px 32px; font-weight: 600; font-size: 16px;">
        ${text}
      </a>
    </td>
  </tr>
</table>`;
}

/**
 * Info box
 */
function infoBox(content: string, borderColor: string = COLORS.primary): string {
  return `
<div style="background: ${COLORS.gray[50]}; border-left: 4px solid ${borderColor}; padding: 16px 20px; margin: 20px 0; border-radius: 0 8px 8px 0;">
  ${content}
</div>`;
}

/**
 * Alert box (for warnings/errors)
 */
function alertBox(title: string, message: string, type: 'error' | 'warning' | 'success' = 'error'): string {
  const colors = {
    error: { bg: '#fef2f2', border: COLORS.error, title: '#991b1b', text: '#7f1d1d' },
    warning: { bg: '#fffbeb', border: COLORS.warning, title: '#92400e', text: '#78350f' },
    success: { bg: '#ecfdf5', border: COLORS.success, title: '#065f46', text: '#064e3b' },
  };
  const c = colors[type];

  return `
<div style="background: ${c.bg}; border-left: 4px solid ${c.border}; padding: 16px 20px; margin: 20px 0; border-radius: 0 8px 8px 0;">
  <p style="color: ${c.title}; font-size: 14px; font-weight: 600; margin: 0 0 8px;">${title}</p>
  <p style="color: ${c.text}; font-size: 14px; margin: 0;">${message}</p>
</div>`;
}

// ============================================
// EMAIL TEMPLATES
// ============================================

/**
 * Escape user-supplied text before it is interpolated into an HTML email.
 * Prevents HTML/script injection from the contact form into the admin inbox.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface ContactFormData {
  name: string;
  email: string;
  subject: string;
  message: string;
}

/**
 * Notification email sent to the BahrainNights team when the contact form is used.
 * Reply-To is the visitor so hitting reply reaches them directly.
 */
export function contactFormNotification(data: ContactFormData): string {
  const name = escapeHtml(data.name);
  const email = escapeHtml(data.email);
  const subject = escapeHtml(data.subject || 'General enquiry');
  const message = escapeHtml(data.message).replace(/\n/g, '<br />');

  return baseLayout(`
    ${gradientHeader('New Contact Enquiry', 'Someone got in touch via bahrainnights.com', '📩')}
    ${contentBody(`
      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        A new message was submitted through the contact form on BahrainNights.com.
      </p>

      ${infoBox(`
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td style="padding: 4px 0; font-size: 14px; color: ${COLORS.gray[500]}; width: 110px; vertical-align: top;">Name</td>
            <td style="padding: 4px 0; font-size: 14px; color: ${COLORS.gray[900]}; font-weight: 600;">${name}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; font-size: 14px; color: ${COLORS.gray[500]}; vertical-align: top;">Email</td>
            <td style="padding: 4px 0; font-size: 14px;"><a href="mailto:${email}" style="color: ${COLORS.primary};">${email}</a></td>
          </tr>
          <tr>
            <td style="padding: 4px 0; font-size: 14px; color: ${COLORS.gray[500]}; vertical-align: top;">Subject</td>
            <td style="padding: 4px 0; font-size: 14px; color: ${COLORS.gray[900]}; font-weight: 600;">${subject}</td>
          </tr>
        </table>
      `)}

      <p style="color: ${COLORS.gray[500]}; font-size: 13px; font-weight: 600; margin: 24px 0 8px; text-transform: uppercase; letter-spacing: 0.5px;">Message</p>
      <div style="background: ${COLORS.gray[50]}; border: 1px solid ${COLORS.gray[200]}; border-radius: 8px; padding: 18px 20px; color: ${COLORS.gray[900]}; font-size: 15px; line-height: 1.7;">
        ${message}
      </div>

      ${primaryButton(`Reply to ${name}`, `mailto:${email}?subject=${encodeURIComponent('Re: ' + (data.subject || 'Your enquiry to BahrainNights'))}`)}
    `)}
  `);
}

/**
 * Confirmation email sent to the visitor after their enquiry is delivered.
 */
export function contactFormConfirmation(data: ContactFormData): string {
  const name = escapeHtml(data.name);

  return baseLayout(`
    ${gradientHeader('Message received', "We'll get back to you soon", '✅')}
    ${contentBody(`
      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Thanks for getting in touch, <strong>${name}</strong> — your message has reached the BahrainNights team.
      </p>

      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        We usually respond within one business day. If it is urgent, call us on
        <a href="tel:+97339007750" style="color: ${COLORS.primary};">+973 3900 7750</a>.
      </p>

      ${infoBox(`
        <p style="color: ${COLORS.gray[500]}; font-size: 14px; margin: 0 0 8px;"><strong>What you sent</strong></p>
        <p style="color: ${COLORS.gray[700]}; font-size: 14px; margin: 0;">${escapeHtml(data.subject || 'General enquiry')}</p>
      `)}

      ${primaryButton('Browse what\'s on', `${SITE_URL}/events`)}
    `)}
  `);
}

/**
 * Venue Registration Confirmation Email
 */
export function venueRegistrationConfirmation(venueName: string): string {
  return baseLayout(`
    ${gradientHeader('Registration Received!', 'We\'re excited to have you', '🎉')}
    ${contentBody(`
      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Thank you for registering <strong>${venueName}</strong> on BahrainNights.com!
      </p>

      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Your registration is now under review. Our team will verify your venue details and you'll receive an email once your venue is approved.
      </p>

      ${infoBox(`
        <p style="color: ${COLORS.gray[500]}; font-size: 14px; margin: 0 0 8px;"><strong>What happens next?</strong></p>
        <ul style="color: ${COLORS.gray[700]}; font-size: 14px; margin: 0; padding-left: 20px;">
          <li>Our team reviews your submission (usually within 24-48 hours)</li>
          <li>You'll receive an approval email with login instructions</li>
          <li>Start adding events and reaching thousands of visitors!</li>
        </ul>
      `)}

      <p style="color: ${COLORS.gray[500]}; font-size: 14px; line-height: 1.6; margin: 20px 0 0;">
        Questions? Contact us at
        <a href="mailto:help@bahrainnights.com" style="color: ${COLORS.primary};">help@bahrainnights.com</a>
      </p>
    `)}
  `);
}

/**
 * Venue Approval Email
 */
export function venueApprovalEmail(venueName: string, venueSlug: string): string {
  const loginUrl = `${SITE_URL}/venue-portal/login`;
  // /places/<slug> is the live profile path. /venues/<slug> is a 404.
  const venueUrl = `${SITE_URL}/places/${venueSlug}`;
  const dashboardUrl = `${SITE_URL}/venue-portal`;

  return baseLayout(`
    ${gradientHeader('Congratulations!', 'Your venue has been approved', '🎉')}
    ${contentBody(`
      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Great news! <strong>${venueName}</strong> has been approved and is now live on BahrainNights.com.
      </p>

      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        You can now:
      </p>

      <ul style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.8; margin: 0 0 20px; padding-left: 20px;">
        <li>Log in to your venue dashboard</li>
        <li>Add and manage events</li>
        <li>Update your venue information</li>
        <li>Reach thousands of potential customers</li>
      </ul>

      ${primaryButton('Log In to Dashboard', loginUrl)}

      ${infoBox(`
        <p style="color: ${COLORS.gray[500]}; font-size: 14px; margin: 0 0 8px;">Your venue is now visible at:</p>
        <a href="${venueUrl}" style="color: ${COLORS.primary}; font-size: 14px; word-break: break-all;">${venueUrl}</a>
      `)}

      <p style="color: ${COLORS.gray[500]}; font-size: 14px; line-height: 1.6; margin: 20px 0 0;">
        Questions? Contact us at
        <a href="mailto:help@bahrainnights.com" style="color: ${COLORS.primary};">help@bahrainnights.com</a>
      </p>
    `)}
  `);
}

/**
 * Venue Rejection Email
 */
export function venueRejectionEmail(venueName: string, reason: string): string {
  const registerUrl = `${SITE_URL}/register-venue`;

  return baseLayout(`
    ${simpleHeader('Venue Registration Update')}
    ${contentBody(`
      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Thank you for registering <strong>${venueName}</strong> on BahrainNights.com.
      </p>

      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Unfortunately, we were unable to approve your venue registration at this time.
      </p>

      ${alertBox('Reason:', reason, 'error')}

      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 20px 0;">
        You're welcome to update your information and submit a new registration. We'd love to have you on the platform!
      </p>

      ${secondaryButton('Register Again', registerUrl)}

      <p style="color: ${COLORS.gray[500]}; font-size: 14px; line-height: 1.6; margin: 20px 0 0;">
        If you have questions about this decision, please contact us at
        <a href="mailto:help@bahrainnights.com" style="color: ${COLORS.primary};">help@bahrainnights.com</a>
      </p>
    `)}
  `);
}

/**
 * Event Approval Email
 */
export function eventApprovalEmail(eventTitle: string, eventSlug: string, venueName: string): string {
  const eventUrl = `${SITE_URL}/events/${eventSlug}`;
  const dashboardUrl = `${SITE_URL}/venue-portal/events`;

  return baseLayout(`
    ${gradientHeader('Event Published!', 'Your event is now live', '🎊')}
    ${contentBody(`
      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Great news! Your event <strong>${eventTitle}</strong> at ${venueName} has been approved and is now live on BahrainNights.com.
      </p>

      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Your event is now visible to thousands of people looking for things to do in Bahrain!
      </p>

      ${primaryButton('View Your Event', eventUrl)}

      ${infoBox(`
        <p style="color: ${COLORS.gray[500]}; font-size: 14px; margin: 0 0 8px;"><strong>Pro tip:</strong></p>
        <p style="color: ${COLORS.gray[700]}; font-size: 14px; margin: 0;">Share your event on social media to reach even more people!</p>
      `)}

      <p style="color: ${COLORS.gray[500]}; font-size: 14px; line-height: 1.6; margin: 20px 0 0;">
        Manage all your events from your <a href="${dashboardUrl}" style="color: ${COLORS.primary};">dashboard</a>.
      </p>
    `)}
  `);
}

/**
 * Event Rejection Email
 */
export function eventRejectionEmail(eventTitle: string, venueName: string, reason: string): string {
  const dashboardUrl = `${SITE_URL}/venue-portal/events`;

  return baseLayout(`
    ${simpleHeader('Event Submission Update')}
    ${contentBody(`
      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Your event <strong>${eventTitle}</strong> at ${venueName} could not be published at this time.
      </p>

      ${alertBox('Reason:', reason, 'error')}

      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 20px 0;">
        You can edit your event and resubmit it for review from your dashboard.
      </p>

      ${secondaryButton('Go to Dashboard', dashboardUrl)}

      <p style="color: ${COLORS.gray[500]}; font-size: 14px; line-height: 1.6; margin: 20px 0 0;">
        Need help? Contact us at
        <a href="mailto:help@bahrainnights.com" style="color: ${COLORS.primary};">help@bahrainnights.com</a>
      </p>
    `)}
  `);
}

/**
 * Password Reset Email
 */
export function passwordResetEmail(resetToken: string, expiresIn: string = '1 hour'): string {
  const resetUrl = `${SITE_URL}/reset-password?token=${resetToken}`;

  return baseLayout(`
    ${simpleHeader('Reset Your Password', COLORS.primary)}
    ${contentBody(`
      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        We received a request to reset your password for your BahrainNights account.
      </p>

      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Click the button below to create a new password:
      </p>

      ${primaryButton('Reset Password', resetUrl)}

      ${alertBox('This link expires in:', expiresIn, 'warning')}

      <p style="color: ${COLORS.gray[500]}; font-size: 14px; line-height: 1.6; margin: 20px 0;">
        If you didn't request a password reset, you can safely ignore this email. Your password will remain unchanged.
      </p>

      <hr style="border: none; border-top: 1px solid ${COLORS.gray[200]}; margin: 30px 0;">

      <p style="color: ${COLORS.gray[500]}; font-size: 12px; line-height: 1.6; margin: 0;">
        If the button doesn't work, copy and paste this link into your browser:<br>
        <a href="${resetUrl}" style="color: ${COLORS.primary}; word-break: break-all; font-size: 11px;">${resetUrl}</a>
      </p>
    `)}
  `);
}

/**
 * Event Submission Confirmation Email (when venue submits an event)
 */
export function eventSubmissionConfirmation(eventTitle: string, venueName: string): string {
  const dashboardUrl = `${SITE_URL}/venue-portal/events`;

  return baseLayout(`
    ${gradientHeader('Event Submitted!', 'We received your event', '📅')}
    ${contentBody(`
      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Thank you for submitting <strong>${eventTitle}</strong> from ${venueName}!
      </p>

      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Your event is now under review. Our team will check the details and you'll receive an email once it's published.
      </p>

      ${infoBox(`
        <p style="color: ${COLORS.gray[500]}; font-size: 14px; margin: 0 0 8px;"><strong>What happens next?</strong></p>
        <ul style="color: ${COLORS.gray[700]}; font-size: 14px; margin: 0; padding-left: 20px;">
          <li>Our team reviews your event (usually within 24 hours)</li>
          <li>You'll receive an email when it's published</li>
          <li>Your event will be visible to thousands of visitors!</li>
        </ul>
      `)}

      ${primaryButton('View Your Events', dashboardUrl)}

      <p style="color: ${COLORS.gray[500]}; font-size: 14px; line-height: 1.6; margin: 20px 0 0;">
        Questions? Contact us at
        <a href="mailto:help@bahrainnights.com" style="color: ${COLORS.primary};">help@bahrainnights.com</a>
      </p>
    `)}
  `);
}

/**
 * THE WELCOME EMAIL - the plain-text version, and the links it uses.
 *
 * Most recipients read the text version, so it is written out in full
 * rather than being a stripped-down rendering of the HTML.
 */

/** The venue's live public page. /places/<slug> - NOT /venues/<slug>. */
export function welcomeVenueUrl(venueSlug: string): string {
  return `${SITE_URL}/places/${venueSlug}`;
}

/** The venue portal, where the venue can change its own listing. */
export function welcomePortalUrl(): string {
  return `${SITE_URL}/venue-portal/dashboard`;
}

/** Who to contact. */
export function welcomeSupportEmail(): string {
  return 'sales@bahrainnights.com';
}

/**
 * The plain-text body of the welcome email.
 *
 * It promises the venue its page and its portal. It does NOT promise
 * visitors, page views or any statistic of any kind, and it does not
 * describe the listing as free.
 */
export function welcomeEmailText(venueName: string, venueSlug: string): string {
  return [
    `Welcome to Bahrain Nights`,
    ``,
    `Hello ${venueName},`,
    ``,
    `Your venue is now live on Bahrain Nights. Your public profile is here:`,
    ``,
    welcomeVenueUrl(venueSlug),
    ``,
    `You can keep it up to date from your venue portal:`,
    ``,
    welcomePortalUrl(),
    ``,
    `From the portal you can update your profile details and opening hours,`,
    `add photos to your gallery, and post your events and offers.`,
    ``,
    `Need anything changed, or want to add something else? Email us at`,
    `${welcomeSupportEmail()} and we will help.`,
    ``,
    `Welcome to Bahrain Nights.`,
  ].join('\n');
}

/**
 * THE WELCOME EMAIL - sent when a venue registration is APPROVED.
 *
 * It is NOT sent when the form is submitted: a pending venue should not be
 * welcomed to a platform it is not on yet. The registration submission keeps
 * its own acknowledgement email; approval sends this one.
 *
 * WHAT IT PROMISES, AND WHAT IT DOES NOT
 *
 * It tells the venue its live page is up, where that page is, and what it
 * can change itself. It does NOT promise visitors, page views or any
 * statistic of any kind - the site does not have a track record it can
 * honestly promise yet, and an email that over-promises is worse than one
 * that says less. It also does not describe the listing as free.
 */
export function welcomeEmail(venueName: string, venueSlug: string): string {
  const venueUrl = welcomeVenueUrl(venueSlug);
  const portalUrl = welcomePortalUrl();
  const supportEmail = welcomeSupportEmail();

  return baseLayout(`
    ${gradientHeader('Welcome to Bahrain Nights', `${venueName} is live`, '🌟')}
    ${contentBody(`
      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Hello ${escapeHtml(venueName)},
      </p>

      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Your venue is now live on Bahrain Nights. Your public profile is here:
      </p>

      ${infoBox(`
        <p style="color: ${COLORS.gray[500]}; font-size: 14px; margin: 0 0 8px;">Your live page:</p>
        <a href="${venueUrl}" style="color: ${COLORS.primary}; font-size: 14px; word-break: break-all;">${venueUrl}</a>
      `)}

      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        You can keep it up to date from your venue portal:
      </p>

      ${infoBox(`
        <p style="color: ${COLORS.gray[500]}; font-size: 14px; margin: 0 0 8px;">Your venue portal:</p>
        <a href="${portalUrl}" style="color: ${COLORS.primary}; font-size: 14px; word-break: break-all;">${portalUrl}</a>
      `)}

      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 12px;">
        From the portal you can update your profile details and opening hours,
        add photos to your gallery, and post your events and offers.
      </p>

      ${primaryButton('Open your venue portal', portalUrl)}

      <p style="color: ${COLORS.gray[500]}; font-size: 14px; line-height: 1.6; margin: 20px 0 0; text-align: center;">
        Need anything changed, or want to add something else? Email us at
        <a href="mailto:${supportEmail}" style="color: ${COLORS.primary};">${supportEmail}</a>
        and we will help.
      </p>
    `)}
  `);
}
/**
 * Password Changed Confirmation Email
 */
export function passwordChangedEmail(): string {
  const loginUrl = `${SITE_URL}/venue-portal/login`;

  return baseLayout(`
    ${simpleHeader('Password Changed', COLORS.success)}
    ${contentBody(`
      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        Your BahrainNights account password has been successfully changed.
      </p>

      <p style="color: ${COLORS.gray[700]}; font-size: 16px; line-height: 1.6; margin: 0 0 20px;">
        You can now log in with your new password.
      </p>

      ${primaryButton('Log In Now', loginUrl)}

      ${alertBox('Security notice:', 'If you did not make this change, please contact us immediately at help@bahrainnights.com', 'warning')}

      <p style="color: ${COLORS.gray[500]}; font-size: 14px; line-height: 1.6; margin: 20px 0 0;">
        Questions? Contact us at
        <a href="mailto:help@bahrainnights.com" style="color: ${COLORS.primary};">help@bahrainnights.com</a>
      </p>
    `)}
  `);
}

// Export all templates
export default {
  venueRegistrationConfirmation,
  venueApprovalEmail,
  venueRejectionEmail,
  eventSubmissionConfirmation,
  eventApprovalEmail,
  eventRejectionEmail,
  passwordResetEmail,
  passwordChangedEmail,
  welcomeEmail,
};
