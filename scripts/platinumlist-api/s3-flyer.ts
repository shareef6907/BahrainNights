/**
 * THE FLYER, INTO BAHRAIN NIGHTS' OWN S3 BUCKET.
 *
 * WHY THIS IS HERE AND NOT THE SHARED PROCESSOR
 * ---------------------------------------------
 * The repo already has an uploader:
 *
 *     scrapers/events/utils/image-processor.ts  ->  processEventImage()
 *
 * but it cannot run in this script:
 *
 *   - it needs @aws-sdk/client-s3, which is not a dependency of
 *     scripts/platinumlist-api/package.json, and that package is
 *     installed on its own in the workflow
 *   - it pulls in the AI image generator, which is not wanted on the
 *     sync path
 *   - it is TypeScript with extensionless relative imports, which the
 *     ESM/CJS split makes awkward here (see shared.ts)
 *
 * So this is a small, self-contained uploader that writes to the SAME
 * place and in the SAME shape:
 *
 *     processed/scraped-events/<source>/<YYYY-MM>/<slug>-<hash>.webp
 *
 * which is the layout the site's existing 5 uploaded event posters use.
 *
 * IT CONVERTS TO WEBP ONLY IF THE SOURCE IS ALREADY WEBP OR JPEG. A
 * source image is uploaded as it is otherwise, so nothing is lost.
 *
 * AND A HOT LINK IS BETTER THAN NO IMAGE
 * --------------------------------------
 * If the upload fails, the caller keeps the source URL. A remote image
 * beats no image, and the next sync tries the upload again.
 */
import * as crypto from 'crypto';
import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const BUCKET =
  process.env.BAHRAINNIGHTS_S3_BUCKET || process.env.AWS_S3_BUCKET || 'bahrainnights-production';
const REGION = process.env.BAHRAINNIGHTS_AWS_REGION || process.env.AWS_REGION || 'me-south-1';

const s3 = new S3Client({
  region: REGION,
  credentials: {
    accessKeyId: process.env.BAHRAINNIGHTS_AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey:
      process.env.BAHRAINNIGHTS_AWS_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY || '',
  },
});

/*
 * THE PUBLIC URL IS BUILT FROM THE BUCKET WE UPLOAD TO.
 *
 * It used to prefer NEXT_PUBLIC_S3_URL, which is a DIFFERENT bucket in
 * some environments - the local .env.local points it at
 * bahrainnights-production-us while production is
 * bahrainnights-production in me-south-1. A url that names a bucket we
 * did not upload to serves a 404, so the two have to be derived from
 * the same place.
 *
 * The site's existing 5 uploaded event posters are at:
 *
 *   https://bahrainnights-production.s3.me-south-1.amazonaws.com/processed/...
 *
 * so that is the shape.
 */
const PUBLIC_URL = `https://${BUCKET}.s3.${REGION}.amazonaws.com/processed`;

/** The image type, from the magic bytes. */
function imageMime(buf: Buffer): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  )
    return 'image/png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP')
    return 'image/webp';
  if (buf.length >= 4 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif';
  return null;
}

/** The file extension that goes with the type. */
function extensionFor(mime: string): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/gif') return 'gif';
  if (mime === 'image/jpeg') return 'jpg';
  return 'webp';
}

/**
 * Upload an event flyer to our own bucket.
 *
 * Returns the S3 URL, or null if the upload could not be done.
 */
export async function uploadEventFlyer(
  imageUrl: string | null,
  eventSlug: string,
  sourceName: string
): Promise<string | null> {
  if (!imageUrl || !imageUrl.startsWith('http')) return null;

  const hasCredentials =
    (process.env.BAHRAINNIGHTS_AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID) &&
    (process.env.BAHRAINNIGHTS_AWS_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY);
  if (!hasCredentials) {
    console.warn(
      '[flyer] no AWS credentials in the environment - the flyer stays on the source url'
    );
    return null;
  }

  try {
    const response = await fetch(imageUrl, {
      headers: { 'User-Agent': UA, Accept: 'image/*' },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) return null;

    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length < 1000) return null;

    // The header is the CDN's opinion; the BYTES are the truth.
    const mime = imageMime(buf);
    if (!mime) return null;

    const hash = crypto.createHash('md5').update(imageUrl).digest('hex').slice(0, 12);
    const now = new Date();
    const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const folder = `scraped-events/${sourceName}/${yearMonth}`;
    const filename = `${eventSlug}-${hash}.${extensionFor(mime)}`;
    const key = `processed/${folder}/${filename}`;

    // Already there?
    try {
      await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
      return `${PUBLIC_URL}/${folder}/${filename}`;
    } catch {
      /* not there yet */
    }

    await s3.send(
      new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: buf, ContentType: mime })
    );
    return `${PUBLIC_URL}/${folder}/${filename}`;
  } catch (error) {
    /*
     * THE REASON IS LOGGED.
     *
     * The uploader used to swallow every error, so a wrong bucket, a
     * wrong region or a missing permission looked exactly like "there
     * was no upload" - which is not the same thing, and cannot be told
     * apart from the log.
     *
     * The fallback is still the same: the source url is kept, a remote
     * image beats no image, and the next sync tries again. But now the
     * reason is visible.
     */
    console.warn(
      `[flyer] the upload failed for ${imageUrl}: ${String(
        (error as Error)?.message || error
      ).slice(0, 160)}`
    );
    return null;
  }
}
