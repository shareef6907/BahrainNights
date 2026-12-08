/**
 * THE IMAGE TYPE, FROM THE BYTES.
 *
 * A CDN that serves a real image under `application/octet-stream` is
 * common - it is what a static file host does when nobody told it the
 * extension's MIME type. The header is then wrong and the file is
 * perfectly good.
 *
 * This matters because the image-validation in
 * src/lib/scrapers/bahrain-calendar.ts decides whether a poster goes
 * near the database, and it reads the CONTENT-TYPE. When the CDN gets
 * that wrong, a working flyer is thrown away and the event renders
 * with no poster.
 *
 * The file itself does not lie. Every image format has a magic number
 * at a fixed offset:
 *
 *     JPEG  FF D8 FF
 *     PNG   89 50 4E 47 0D 0A 1A 0A
 *     GIF   47 49 46 38
 *     WEBP  RIFF....WEBP
 *     AVIF  ....ftypavif
 *     BMP   42 4D
 *     TIFF  49 49 2A 00  /  4D 4D 00 2A
 *     SVG   <svg  or  <?xml
 *
 * So the type can be read from the bytes, and the header only has to
 * agree when it claims something.
 */

/** The magic bytes, and the MIME type they mean. */
const SIGNATURES: Array<{ mime: string; test: (b: Buffer) => boolean }> = [
  { mime: 'image/jpeg', test: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    mime: 'image/png',
    test: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47 &&
      b[4] === 0x0d &&
      b[5] === 0x0a &&
      b[6] === 0x1a &&
      b[7] === 0x0a,
  },
  { mime: 'image/gif', test: (b) => b.length >= 4 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 },
  {
    mime: 'image/webp',
    test: (b) =>
      b.length >= 12 &&
      b.toString('ascii', 0, 4) === 'RIFF' &&
      b.toString('ascii', 8, 12) === 'WEBP',
  },
  {
    mime: 'image/avif',
    test: (b) =>
      b.length >= 12 &&
      b.toString('ascii', 4, 8) === 'ftyp' &&
      (b.toString('ascii', 8, 12) === 'avif' || b.toString('ascii', 8, 12) === 'avis'),
  },
  { mime: 'image/bmp', test: (b) => b.length >= 2 && b[0] === 0x42 && b[1] === 0x4d },
  {
    mime: 'image/tiff',
    test: (b) =>
      b.length >= 4 &&
      ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0x00) ||
        (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0x00 && b[3] === 0x2a)),
  },
];

/**
 * The image type of a buffer, from its magic bytes.
 *
 * Returns null for anything that is not a recognised image. That is
 * the important half: an HTML error page served as an image is REJECTED,
 * so the validation still keeps broken posters out.
 */
export function imageMimeFromBytes(buf: Buffer | Uint8Array | null | undefined): string | null {
  if (!buf) return null;
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  if (b.length === 0) return null;

  // SVG is text, so it is checked separately.
  const head = b.toString('utf8', 0, Math.min(b.length, 256)).trim().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
    return 'image/svg+xml';
  }

  for (const sig of SIGNATURES) {
    try {
      if (sig.test(b)) return sig.mime;
    } catch {
      /* a truncated buffer simply does not match */
    }
  }
  return null;
}

/**
 * Is this buffer an image?
 *
 * The same test the header would answer, but read from the bytes.
 */
export function isImageBytes(buf: Buffer | Uint8Array | null | undefined): boolean {
  return imageMimeFromBytes(buf) !== null;
}
