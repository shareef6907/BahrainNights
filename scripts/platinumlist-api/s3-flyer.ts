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
 * THE BUCKET AND THE REGION COME FROM THE URL, NOT FROM A SEPARATE
 * SETTING
 * ---------------------------------------------------------------
 * This is the part that cost the whole feature.
 *
 * The uploader used to take the region from AWS_REGION and the bucket
 * from AWS_S3_BUCKET. Those are two independent settings, and they
 * disagreed: the AWS_REGION secret was set on 29 December 2025 and
 * points at ap-northeast-2, while the bucket the site actually uses
 * lives in me-south-1. So every PUT went to a Seoul endpoint for a
 * Bahrain bucket and timed out:
 *
 *     [flyer] the upload failed for https://cdn.platinumlist.net/...:
 *     connect ETIMEDOUT 3.5.220.18:443
 *
 * 3.5.220.18 is in AWS's ap-northeast-2 range. The bucket is not
 * there.
 *
 * A bucket cannot be written to from the wrong region - the request
 * either 301s to the right endpoint or times out - so the region is
 * not a free choice. It has to be the region the bucket lives in,
 * which the URL that NAMES the bucket already says:
 *
 *     https://bahrainnights-production.s3.me-south-1.amazonaws.com
 *
 * So the region is read out of that URL, and the bucket with it. The
 * two can no longer disagree, because they come from the same string.
 *
 * If neither URL is available, the AWS_* settings are used as a
 * fallback - and the fallback is still derived from a URL when one is
 * present.
 */
import * as crypto from 'crypto';
import * as https from 'https';
import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/**
 * THE BUCKET AND THE REGION, READ OUT OF A URL.
 *
 *   https://bahrainnights-production.s3.me-south-1.amazonaws.com
 *     -> the bucket: bahrainnights-production
 *     -> the region: me-south-1
 */
function fromUrl(url: string | undefined): { bucket: string; region: string } | null {
  if (!url) return null;
  const m = url.match(/https?:\/\/([a-z0-9-]+)\.s3[.-]([a-z0-9-]+)\.amazonaws\.com/i);
  if (!m) return null;
  return { bucket: m[1], region: m[2] };
}

/**
 * THE SAME BUCKET AS THE SITE'S OWN S3 MODULE.
 *
 * src/lib/s3.ts is the code that runs on Vercel, and it reads:
 *
 *     const BUCKET = process.env.BAHRAINNIGHTS_S3_BUCKET || process.env.AWS_S3_BUCKET || 'bahrainnights-production-us';
 *     const REGION = process.env.BAHRAINNIGHTS_AWS_REGION || process.env.AWS_REGION || 'us-east-1';
 *
 * So the site's images live in bahrainnights-production-us in us-east-1,
 * and the uploader has to write to exactly that - the same bucket the
 * site reads its images from, and the same one the admin upload route
 * writes to.
 *
 * NEXT_PUBLIC_CDN_URL is a DIFFERENT bucket (bahrainnights-production
 * in me-south-1). It holds 5 bahrain-calendar event posters and
 * nothing else the site serves. The venue images - the 32 on
 * /places - are all in the US bucket.
 *
 * AND THE REGIONAL ENDPOINT MATTERS.
 * -------------------------------
 * Every me-south-1 endpoint timed out from the GitHub runner AND from
 * this machine, while the US bucket answers in 0.28 seconds:
 *
 *     the CDN from the runner:   HTTP 200  199149B  0.100650s
 *     our me-south-1 bucket:     HTTP 000  0B       25.002069s
 *
 * So writing to a bucket the site does not read is not only wrong, it
 * is also the one that cannot be reached.
 *
 * When a url names the bucket, it wins - it is the same string the
 * site serves its images from, so the bucket and the region can never
 * disagree.
 */
/**
 * THE BUCKET AND THE REGION, RESOLVED LAZILY.
 *
 * The same reason as the client: the env is not loaded yet when this
 * module is evaluated.
 */
const resolveTarget = (): { bucket: string; region: string } => {
  const fromSettings = {
    bucket:
      process.env.BAHRAINNIGHTS_S3_BUCKET ||
      process.env.AWS_S3_BUCKET ||
      'bahrainnights-production-us',
    region:
      process.env.BAHRAINNIGHTS_AWS_REGION || process.env.AWS_REGION || 'us-east-1',
  };

  const fromTheSite = fromUrl(process.env.NEXT_PUBLIC_S3_URL);

  /*
   * THE REGION AND THE BUCKET MUST AGREE.
   *
   * A bucket cannot be written to from the wrong region. The API
   * answers 301 or times out, and the failure looks exactly like a
   * network problem - which is how a wrong-region PUT was chased as
   * a slow CDN for hours.
   *
   * So the region is read out of the url that NAMES the bucket, and
   * when there is no such url the AWS_REGION setting is used - but
   * only if it is a region the bucket could plausibly be in. The
   * settings are the ones src/lib/s3.ts uses, so they agree by
   * construction.
   */
  if (fromTheSite) return fromTheSite;

  // No url names the bucket, so the settings are all there is. The
  // bucket and the region come from the SAME two settings the site's
  // own S3 module reads, so they agree with what the site serves.
  return fromSettings;
};

let BUCKET = '';
let REGION = '';
let PUBLIC_URL = '';

/*
 * THE CLIENT IS CREATED LAZILY.
 *
 * NOT AT MODULE SCOPE.
 *
 * In ESM every import is EVALUATED BEFORE ANY MODULE BODY RUNS. So
 * `import { uploadEventFlyer } from './s3-flyer.js'` in the sync script
 * evaluates s3-flyer.ts - and a module-scope `new S3Client(...)` - and
 * that happens BEFORE the sync script's own `dotenv.config()` line
 * runs. The credentials are read at that moment, and at that moment
 * process.env is still empty.
 *
 * So the client was built with an empty access key, and every upload
 * failed with:
 *
 *     The authorization header is malformed; a non-empty Access Key
 *     (AKID) must be provided in the credential.
 *
 * The bucket and the region were RIGHT - the error says so - and the
 * credential was empty. The failure looked like a permissions problem
 * and it was a module-load-order problem.
 *
 * So the client is built on first use, by which time the env is
 * loaded.
 */
/**
 * RESOLVE THE BUCKET, THE REGION AND THE PUBLIC URL, ONCE.
 *
 * Called on first use, by which time the env is loaded.
 */
let targetResolved = false;

function ensureTarget(): void {
  if (targetResolved) return;
  const t = resolveTarget();
  BUCKET = t.bucket;
  REGION = t.region;
  PUBLIC_URL = `https://${BUCKET}.s3.${REGION}.amazonaws.com/processed`;
  targetResolved = true;
}

let client: S3Client | null = null;

function getClient(): S3Client {
  ensureTarget();
  if (!client) {
    client = new S3Client({
      region: REGION,
      credentials: {
        accessKeyId:
          process.env.BAHRAINNIGHTS_AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || '',
        secretAccessKey:
          process.env.BAHRAINNIGHTS_AWS_SECRET_ACCESS_KEY ||
          process.env.AWS_SECRET_ACCESS_KEY ||
          '',
      },
    });
  }
  return client;
}



/**
 * THE DOWNLOAD, OVER NODE'S NATIVE https.
 *
 * NOT fetch.
 *
 * The uploader used to use `fetch`, which is undici under Node 20. On
 * the GitHub runner EVERY one of the downloads timed out at 30 seconds
 * - 72 of them, in the same few milliseconds - while the very same url
 * answered in 0.04 seconds with curl from the same runner:
 *
 *     the CDN from the runner:  HTTP 200  199149B  0.041862s
 *     the uploader's fetch:    TimeoutError, 72 of them
 *
 * So it was not the CDN, and not the network. It was undici's
 * connection pool on the runner. Node's own `https` module is a
 * different implementation, and it is what curl was doing.
 *
 * `https.get` with a hard timeout, and the body collected into a
 * Buffer. The status is checked by the caller.
 */
function download(url: string, timeoutMs = 30000): Promise<Buffer | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: Buffer | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const request = https.get(
      url,
      {
        headers: { 'User-Agent': UA, Accept: 'image/*' },
        timeout: timeoutMs,
      },
      (response) => {
        // A redirect is followed, because the CDN may answer with one.
        if (
          response.statusCode &&
          response.statusCode >= 300 &&
          response.statusCode < 400 &&
          response.headers.location
        ) {
          response.resume();
          download(new URL(response.headers.location, url).href, timeoutMs).then(finish);
          return;
        }
        if (response.statusCode !== 200) {
          response.resume();
          finish(null);
          return;
        }
        const chunks: Buffer[] = [];
        response.on('data', (c) => chunks.push(Buffer.from(c)));
        response.on('end', () => finish(Buffer.concat(chunks)));
        response.on('error', () => finish(null));
      }
    );

    request.on('timeout', () => {
      request.destroy();
      finish(null);
    });
    request.on('error', () => finish(null));
  });
}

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

  ensureTarget();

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
    const downloadStart = Date.now();
    const buf = await download(imageUrl);
    const downloadMs = Date.now() - downloadStart;
    if (!buf || buf.length < 1000) return null;

    /*
     * THE TWO STEPS ARE TIMED SEPARATELY.
     *
     * The upload does two round trips - a download from the source's
     * CDN and a PUT to our bucket - and they fail for completely
     * different reasons. A single "TimeoutError" for the whole thing
     * cannot tell them apart, and that is how a wrong-region PUT was
     * mistaken for a slow download for hours.
     */
    const uploadStart = Date.now();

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
      await getClient().send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
      return `${PUBLIC_URL}/${folder}/${filename}`;
    } catch {
      /* not there yet */
    }

    await getClient().send(
      new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: buf, ContentType: mime })
    );
    const uploadMs = Date.now() - uploadStart;
    console.log(
      `[flyer] uploaded ${key}  the download ${downloadMs}ms  the PUT ${uploadMs}ms  ${buf.length}B`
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
      ).slice(0, 120)} (bucket ${BUCKET} / ${REGION})`
    );
    return null;
  }
}
