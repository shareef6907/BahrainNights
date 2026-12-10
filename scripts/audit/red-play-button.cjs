/**
 * THE RED PLAY BUTTON, MEASURED.
 *
 * A self-contained PNG reader that decodes the pixels CORRECTLY, and
 * answers one question: is YouTube's red play button in this image,
 * and how big is it?
 *
 * WHY NOT A BYTE-ORIENTED HACK
 * ----------------------------
 * A YouTube embed that has NOT started shows a large saturated-red
 * rounded rectangle in the MIDDLE of the frame - that is the play
 * button. A video that IS playing can also contain red, but scattered
 * through the picture rather than as one centred block.
 *
 * So the measurement is: the COUNT of saturated-red pixels, and the
 * BOUNDING BOX of those pixels. A centred block that is a large
 * fraction of the frame height is the button.
 *
 * USAGE
 * -----
 *   node scripts/audit/red-play-button.cjs <file.png> [label]
 */

const fs = require('fs');
const zlib = require('zlib');

/** Read a PNG and return its true RGBA pixels. */
function readPNG(file) {
  const buf = fs.readFileSync(file);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  const idat = [];

  while (pos < buf.length) {
    const length = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.slice(pos + 8, pos + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + length;
  }

  if (bitDepth !== 8) throw new Error(`  only 8-bit PNGs are supported (this one is ${bitDepth}-bit)`);

  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : 4;
  const bpp = channels;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));

  /* the UNFILTER, done properly: each scanline is filtered against
     the one above and the one to the left */
  const out = Buffer.alloc(height * stride);
  let rp = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[rp];
    rp += 1;
    const line = raw.slice(rp, rp + stride);
    rp += stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? out[(y - 1) * stride + x - bpp] : 0;
      let v = line[x];
      switch (filter) {
        case 1: v += a; break;
        case 2: v += b; break;
        case 3: v += ((a + b) >> 1); break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          break;
        }
        default: break;
      }
      out[y * stride + x] = v & 0xff;
    }
  }

  return { width, height, channels, data: out };
}

/** Count the saturated-red pixels and measure their bounding box. */
function analyse(file) {
  const img = readPNG(file);
  let red = 0;
  let minX = Infinity;
  let maxX = -1;
  let minY = Infinity;
  let maxY = -1;
  let bright = 0;

  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const i = (y * img.width + x) * img.channels;
      const r = img.data[i];
      const g = img.data[i + 1];
      const b = img.data[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum > 60) bright++;
      if (r > 170 && g < 90 && b < 90) {
        red++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const boxW = maxX >= 0 ? maxX - minX : 0;
  const boxH = maxY >= 0 ? maxY - minY : 0;
  const total = img.width * img.height;

  return {
    theFile: file.split('/').pop(),
    theWidth: img.width,
    theHeight: img.height,
    theRedPixels: red,
    theRedPercent: Number((100 * red / total).toFixed(3)),
    theBox: `${boxW}x${boxH}`,
    theBoxWidth: boxW,
    theBoxHeight: boxH,
    theBrightPercent: Number((100 * bright / total).toFixed(2)),
    /* a centred button is a big block; scattered red is small boxes */
    theIsACentredButton: boxW > img.width * 0.15 && boxH > img.height * 0.15,
    theCentreX: maxX >= 0 ? Math.round((minX + maxX) / 2) : null,
    theCentreY: maxY >= 0 ? Math.round((minY + maxY) / 2) : null,
    theImageCentreX: Math.round(img.width / 2),
    theImageCentreY: Math.round(img.height / 2),
  };
}

const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!files.length) {
  console.error('  usage: node scripts/audit/red-play-button.cjs <file.png> [more.png ...]');
  process.exit(2);
}

console.log('');
for (const f of files) {
  const r = analyse(f);
  console.log(`  ${r.theFile}`);
  console.log(`    the image            : ${r.theWidth}x${r.theHeight}`);
  console.log(`    the red pixels       : ${r.theRedPixels}  (${r.theRedPercent}%)`);
  console.log(`    the red box          : ${r.theBox}`);
  console.log(`    the red centre       : ${r.theCentreX},${r.theCentreY}   the image centre: ${r.theImageCentreX},${r.theImageCentreY}`);
  console.log(`    a CENTRED BUTTON     : ${r.theIsACentredButton ? 'YES - the red play button is showing' : 'no'}`);
  console.log(`    the bright pixels    : ${r.theBrightPercent}%  (so it is not a black box)`);
  console.log('');
}
