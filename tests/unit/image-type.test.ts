/**
 * THE IMAGE TYPE, FROM THE BYTES.
 *
 * THE DEFECT THIS PREVENTS
 * ------------------------
 * tourismbh.com - the host bahrain.com serves its flyers from - answers
 * every request with `content-type: application/octet-stream`, even for
 * a perfectly good WebP:
 *
 *     HEAD  content-type: application/octet-stream
 *     GET   content-type: application/octet-stream
 *           the bytes:      524946462653000057454250 -> RIFF  (WEBP)
 *
 * The image validation in src/lib/scrapers/bahrain-calendar.ts decided
 * whether a poster went near the database by reading the CONTENT-TYPE.
 * Both checks failed, so working flyers were thrown away - and 16 of the
 * 19 bahrain.com events went live with no poster at all.
 *
 * The header is the CDN's opinion. The BYTES are the truth, and every
 * image format has a magic number at a fixed offset. So the bytes are
 * read.
 *
 * THE OTHER HALF, WHICH MATTERS MORE
 * ---------------------------------
 * An HTML error page served with a 200 has NO magic number, so it is
 * still rejected. A broken poster must never reach the database - that
 * is what shipped.
 *
 * RUN IT
 * ------
 *     npx tsx --test tests/unit/image-type.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { imageMimeFromBytes, isImageBytes } from '../../src/lib/images/image-type';

/** The bytes of a real file, built from its magic number. */
function withMagic(magic: number[] | string, rest = 'x') {
  const head = typeof magic === 'string' ? Buffer.from(magic, 'binary') : Buffer.from(magic);
  return Buffer.concat([head, Buffer.from(rest.repeat(64))]);
}

test('a JPEG is recognised from its magic bytes', () => {
  const buf = withMagic([0xff, 0xd8, 0xff, 0xe0]);
  assert.equal(imageMimeFromBytes(buf), 'image/jpeg');
  assert.equal(isImageBytes(buf), true);
});

test('a PNG is recognised from its magic bytes', () => {
  const buf = withMagic([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(imageMimeFromBytes(buf), 'image/png');
});

test('a GIF is recognised from its magic bytes', () => {
  const buf = withMagic([0x47, 0x49, 0x46, 0x38]);
  assert.equal(imageMimeFromBytes(buf), 'image/gif');
});

test('a WEBP is recognised from its magic bytes', () => {
  // RIFF....WEBP - the 4 size bytes in between are what the file says
  // about its own length, and the type is at offset 8.
  const buf = Buffer.concat([
    Buffer.from('RIFF', 'ascii'),
    Buffer.from([0x20, 0x00, 0x00, 0x00]),
    Buffer.from('WEBP', 'ascii'),
    Buffer.from('x'.repeat(64), 'ascii'),
  ]);
  assert.equal(imageMimeFromBytes(buf), 'image/webp');
  assert.equal(isImageBytes(buf), true);
});

test('an AVIF is recognised from its magic bytes', () => {
  const buf = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x20]),
    Buffer.from('ftyp', 'ascii'),
    Buffer.from('avif', 'ascii'),
    Buffer.from('x'.repeat(64), 'ascii'),
  ]);
  assert.equal(imageMimeFromBytes(buf), 'image/avif');
});

test('an SVG is recognised from its text', () => {
  const buf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8');
  assert.equal(imageMimeFromBytes(buf), 'image/svg+xml');
});

test('an HTML error page is NOT an image', () => {
  // This is the case that must never reach the database: a server that
  // answers 200 with an error page.
  const buf = Buffer.from(
    '<!DOCTYPE html><html><head><title>404 Not Found</title></head><body>Not found</body></html>',
    'utf8'
  );
  assert.equal(imageMimeFromBytes(buf), null);
  assert.equal(isImageBytes(buf), false);
});

test('a JSON error body is NOT an image', () => {
  const buf = Buffer.from('{"error":{"message":"Event not found","code":103}}', 'utf8');
  assert.equal(isImageBytes(buf), false);
});

test('plain text is NOT an image', () => {
  assert.equal(isImageBytes(Buffer.from('just some text', 'utf8')), false);
});

test('an empty buffer is NOT an image', () => {
  assert.equal(imageMimeFromBytes(Buffer.alloc(0)), null);
  assert.equal(imageMimeFromBytes(null), null);
  assert.equal(imageMimeFromBytes(undefined), null);
});

test('a truncated buffer is NOT an image', () => {
  // Two bytes of a JPEG is not a JPEG.
  assert.equal(isImageBytes(Buffer.from([0xff, 0xd8])), false);
});

test('the PNG signature is not matched by a partial one', () => {
  // The first four bytes match PNG, the rest do not.
  assert.equal(isImageBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47])), false);
});
