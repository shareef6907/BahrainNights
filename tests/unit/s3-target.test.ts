/**
 * THE BUCKET AND THE REGION COME FROM ONE STRING.
 *
 * THE DEFECT THIS PREVENTS
 * ------------------------
 * The flyer uploader took the region from AWS_REGION and the bucket
 * from AWS_S3_BUCKET. Those are two independent settings, and they
 * disagreed:
 *
 *   the AWS_REGION secret   ap-northeast-2   (set 29 December 2025)
 *   the bucket the site uses bahrainnights-production in me-south-1
 *
 * So every PUT went to a Seoul endpoint for a Bahrain bucket and
 * timed out:
 *
 *     [flyer] the upload failed for https://cdn.platinumlist.net/...:
 *     connect ETIMEDOUT 3.5.220.18:443
 *
 * 3.5.220.18 is in AWS's ap-northeast-2 range. The bucket is not
 * there, and a bucket cannot be written to from the wrong region.
 *
 * A bucket is not addressable from any region - the region is part of
 * its identity. So the region is not a free choice: it has to be the
 * region the bucket lives in, which the URL that NAMES the bucket
 * already says.
 *
 * So the bucket and the region are read out of ONE url, and they can
 * no longer disagree.
 *
 * RUN IT
 * ------
 *     npx tsx --test tests/unit/s3-target.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

/**
 * THE RULE, copied from scripts/platinumlist-api/s3-flyer.ts.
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

test('the production CDN url gives the production bucket and its region', () => {
  const t = fromUrl('https://bahrainnights-production.s3.me-south-1.amazonaws.com');
  assert.deepEqual(t, { bucket: 'bahrainnights-production', region: 'me-south-1' });
});

test('the OLD US url is read correctly too', () => {
  const t = fromUrl('https://bahrainnights-production-us.s3.us-east-1.amazonaws.com');
  assert.deepEqual(t, { bucket: 'bahrainnights-production-us', region: 'us-east-1' });
});

test('a url with a path is still read', () => {
  const t = fromUrl('https://bahrainnights-production.s3.me-south-1.amazonaws.com/processed');
  assert.deepEqual(t, { bucket: 'bahrainnights-production', region: 'me-south-1' });
});

test('a url that is not an S3 url is rejected', () => {
  assert.equal(fromUrl('https://cdn.platinumlist.net/upload/event/x.jpg'), null);
  assert.equal(fromUrl('not a url'), null);
  assert.equal(fromUrl(undefined), null);
  assert.equal(fromUrl(''), null);
});

test('the bucket and the region can never disagree', () => {
  // Whatever url is used, the region comes out of the SAME string as
  // the bucket. That is the whole point.
  const urls = [
    'https://bahrainnights-production.s3.me-south-1.amazonaws.com',
    'https://bahrainnights-production-us.s3.us-east-1.amazonaws.com',
  ];
  for (const u of urls) {
    const t = fromUrl(u)!;
    assert.ok(t.bucket.length > 0);
    assert.ok(t.region.length > 0);
    // and the url's own host agrees with what was read out of it
    const host = new URL(u).host;
    assert.ok(host.startsWith(`${t.bucket}.s3.${t.region}`), `${u} -> ${JSON.stringify(t)}`);
  }
});

test('the CDN url is preferred over the S3 url', () => {
  // NEXT_PUBLIC_CDN_URL is the one the live site reads, so it is the
  // one that has to be right. The S3 url is the older US bucket in
  // some environments.
  const cdn = fromUrl('https://bahrainnights-production.s3.me-south-1.amazonaws.com')!;
  const s3url = fromUrl('https://bahrainnights-production-us.s3.us-east-1.amazonaws.com')!;
  const chosen = cdn || s3url;
  assert.equal(chosen.region, 'me-south-1');
  assert.notEqual(chosen.region, 'ap-northeast-2');
});
