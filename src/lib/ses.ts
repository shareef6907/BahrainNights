/**
 * AWS SES Email Service for BahrainNights.com
 * Uses AWS SES in eu-west-1 (London) region
 *
 * WHY eu-west-1 AND NOT THE S3 REGION
 *
 * The SES region is a SEPARATE thing from the S3 region, and they are not
 * the same region on this account:
 *
 *   - bahrainnights.com is a VERIFIED SES DOMAIN IDENTITY in eu-west-1.
 *   - In us-east-1 (which is BAHRAINNIGHTS_AWS_REGION - the S3 region) the
 *     verified identities are studentphotos.com and premieralive.com only.
 *     bahrainnights.com is NOT verified there, and that region is still in
 *     the SES sandbox (200 emails/day, 1/second).
 *
 * So SES rejects every BahrainNights message in us-east-1 with
 * "Email address is not verified ... in region US-EAST-1", and the mail
 * silently never arrives.
 *
 * The region is therefore resolved from AWS_SES_REGION first, and falls back
 * to the SES default - NOT to BAHRAINNIGHTS_AWS_REGION, which is the S3
 * region and was the reason nothing was delivered.
 */

import { SESClient, SendEmailCommand, SendEmailCommandInput } from '@aws-sdk/client-ses';

/**
 * The region where bahrainnights.com is a verified SES domain identity.
 * Overridable with AWS_SES_REGION.
 */
const SES_REGION = process.env.AWS_SES_REGION || 'eu-west-1';

// Initialize SES client
const sesClient = new SESClient({
  region: SES_REGION,
  credentials: {
    accessKeyId: process.env.BAHRAINNIGHTS_AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.BAHRAINNIGHTS_AWS_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY || '',
  },
  // Bound the request so a hung/unreachable SES endpoint fails fast instead of
  // blocking until the serverless function timeout is reached.
  requestHandler: {
    requestTimeout: 10_000,
    connectionTimeout: 5_000,
  },
});

const DEFAULT_FROM_EMAIL = process.env.AWS_SES_FROM_EMAIL || 'BahrainNights <noreply@bahrainnights.com>';

export interface EmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  from?: string;
  replyTo?: string;
}

export interface EmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

/**
 * Check if SES is properly configured
 */
export function isSESConfigured(): boolean {
  const accessKeyId = process.env.BAHRAINNIGHTS_AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.BAHRAINNIGHTS_AWS_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY;
  return !!(accessKeyId && secretAccessKey);
}

/**
 * The region SES will actually send from.
 */
export function getSESRegion(): string {
  return SES_REGION;
}

/**
 * Send an email using AWS SES
 *
 * IT NEVER REPORTS SUCCESS UNLESS IT SENT.
 *
 * This used to fall back to console logging and return `{ success: true }`
 * whenever the credentials were missing, which meant a broken deployment
 * looked exactly like a working one: no email, no error, nothing to find.
 * The console fallback now exists for local development ONLY. In production
 * an unsendable email is an ERROR, and it says so loudly.
 */
export async function sendEmail(options: EmailOptions): Promise<EmailResult> {
  const { to, subject, html, text, from = DEFAULT_FROM_EMAIL, replyTo } = options;

  // Convert to array if string
  const toAddresses = Array.isArray(to) ? to : [to];

  // NOT CONFIGURED
  if (!isSESConfigured()) {
    const error = `SES is not configured - missing AWS credentials. Region would be ${SES_REGION}.`;

    if (process.env.NODE_ENV === 'production') {
      // A production deployment with no SES credentials cannot send. Say so
      // loudly, and DO NOT claim success.
      console.error(
        `❌ SES Email Error: ${error} NOT SENDING to ${toAddresses.join(', ')} (subject: "${subject}"). ` +
          `Set BAHRAINNIGHTS_AWS_ACCESS_KEY_ID and BAHRAINNIGHTS_AWS_SECRET_ACCESS_KEY in the Vercel environment.`
      );
      return { success: false, error };
    }

    // Development fallback - log to console
    console.log('======================================');
    console.log('📧 EMAIL (SES not configured - dev mode)');
    console.log('======================================');
    console.log('To:', toAddresses.join(', '));
    console.log('From:', from);
    console.log('Subject:', subject);
    console.log('--------------------------------------');
    console.log('Content preview:', html.substring(0, 300) + '...');
    console.log('======================================');
    return { success: true, messageId: `dev-${Date.now()}` };
  }

  try {
    const params: SendEmailCommandInput = {
      Source: from,
      Destination: {
        ToAddresses: toAddresses,
      },
      Message: {
        Subject: {
          Data: subject,
          Charset: 'UTF-8',
        },
        Body: {
          Html: {
            Data: html,
            Charset: 'UTF-8',
          },
          ...(text && {
            Text: {
              Data: text,
              Charset: 'UTF-8',
            },
          }),
        },
      },
      ...(replyTo && {
        ReplyToAddresses: [replyTo],
      }),
    };

    const command = new SendEmailCommand(params);
    const response = await sesClient.send(command);

    console.log(`📧 Email sent successfully to ${toAddresses.join(', ')}. MessageId: ${response.MessageId}`);

    return {
      success: true,
      messageId: response.MessageId,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    // Loud in every environment: the region is part of the message, because
    // "Email address is not verified ... in region US-EAST-1" is a REGION
    // problem and that word is what tells you where to look.
    console.error(
      `❌ SES Email Error (region ${SES_REGION}): ${errorMessage} - NOT SENDING to ${toAddresses.join(', ')} (subject: "${subject}").`
    );

    // Log more details in development
    if (process.env.NODE_ENV === 'development') {
      console.error('Full error:', error);
    }

    return {
      success: false,
      error: errorMessage,
    };
  }
}

/**
 * Send multiple emails (batch)
 */
export async function sendBulkEmails(
  emails: EmailOptions[]
): Promise<{ sent: number; failed: number; results: EmailResult[] }> {
  const results: EmailResult[] = [];
  let sent = 0;
  let failed = 0;

  for (const email of emails) {
    const result = await sendEmail(email);
    results.push(result);
    if (result.success) {
      sent++;
    } else {
      failed++;
    }
    // Small delay to avoid rate limiting (SES has 14/second limit)
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  return { sent, failed, results };
}

// Export client for advanced use cases
export { sesClient };
