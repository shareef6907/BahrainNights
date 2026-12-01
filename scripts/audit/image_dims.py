"""Read the real pixel dimensions and byte size of image files by URL.

No image library - the dimensions are in the file header, so a few lines of
struct do it. Handles JPEG, PNG and WebP.

Usage: python3 scripts/audit/image_dims.py <url> [<url> ...]
"""
import struct
import sys
import urllib.request


def png_size(b):
    if b[:8] == b'\x89PNG\r\n\x1a\n':
        return struct.unpack('>II', b[16:24])
    return None


def jpeg_size(b):
    i = 2
    while i < len(b) - 9:
        if b[i] != 0xFF:
            i += 1
            continue
        m = b[i + 1]
        if m in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
            h, w = struct.unpack('>HH', b[i + 5:i + 9])
            return w, h
        if m in (0xD8, 0xD9) or 0xD0 <= m <= 0xD7:
            i += 2
            continue
        i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
    return None


def webp_size(b):
    if b[:4] == b'RIFF' and b[8:12] == b'WEBP':
        c = b[12:16]
        if c == b'VP8X':
            return ((b[24] | b[25] << 8 | b[26] << 16) + 1,
                    (b[27] | b[28] << 8 | b[29] << 16) + 1)
        if c == b'VP8 ':
            return (struct.unpack('<H', b[26:28])[0] & 0x3fff,
                    struct.unpack('<H', b[28:30])[0] & 0x3fff)
        if c == b'VP8L':
            b1, b2, b3, b4 = b[21], b[22], b[23], b[24]
            return (((b2 | (b1 << 8)) & 0x3fff) + 1,
                    ((b4 | (b3 << 8)) & 0x3fff) + 1)
    return None


for url in sys.argv[1:]:
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        b = urllib.request.urlopen(req, timeout=30).read()
        sz = png_size(b) or jpeg_size(b) or webp_size(b)
        name = url.rsplit('/', 1)[-1][:46]
        if sz:
            print('  %5d x %-5d  %8.1f KB  %s' % (sz[0], sz[1], len(b) / 1024, name))
        else:
            print('  ?              %8.1f KB  %s' % (len(b) / 1024, name))
    except Exception as e:
        print('  ERROR %s  %s' % (e, url.rsplit('/', 1)[-1][:42]))
