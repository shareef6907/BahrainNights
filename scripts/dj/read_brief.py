#!/usr/bin/env python3
"""
READ THE BRIEF PDF'S TEXT, PROPERLY.

The first attempt pulled the literal bytes out of the content streams,
which for a PDF written by Skia are GLYPH INDEXES into an embedded
subset font, not characters. So the text has to be mapped through the
font's ToUnicode CMap.

This decodes the ToUnicode CMaps and applies them to the text-showing
operators.

Usage: python3 scripts/dj/read_brief.py [pdf path]
"""
import re
import sys
import zlib


def inflate_streams(data: bytes):
    """Every decoded content stream in the PDF."""
    out = []
    for match in re.finditer(rb'stream\r?\n', data):
        start = match.end()
        end = data.find(b'endstream', start)
        if end == -1:
            continue
        raw = data[start:end]
        try:
            out.append(zlib.decompress(raw))
        except Exception:
            pass
    return out


def parse_tounicode(stream: bytes):
    """The glyph -> unicode mapping from a ToUnicode CMap."""
    mapping = {}
    text = stream.decode('latin-1', 'replace')

    # The bfchar form.
    for block in re.findall(r'beginbfchar(.*?)endbfchar', text, re.S):
        for src, dst in re.findall(r'<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>', block):
            code = int(src, 16)
            try:
                value = bytes.fromhex(dst).decode('utf-16-be', 'replace')
            except Exception:
                value = ''
            mapping[code] = value

    # The bfrange form.
    for block in re.findall(r'beginbfrange(.*?)endbfrange', text, re.S):
        for lo, hi, dst in re.findall(
            r'<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>', block
        ):
            start, end = int(lo, 16), int(hi, 16)
            base = int(dst, 16)
            for i in range(end - start + 1):
                try:
                    mapping[start + i] = chr(base + i)
                except Exception:
                    pass
    return mapping


def decode_text(chunk: bytes, mapping: dict):
    """The characters in one content stream, through the mapping."""
    text = chunk.decode('latin-1', 'replace')
    out = []
    # A string in a text-showing operator.
    for match in re.finditer(r'\((?:[^()\\]|\\.)*\)', text):
        literal = match.group(0)[1:-1]
        # Unescape, then treat each byte as a glyph code.
        raw = bytearray()
        i = 0
        while i < len(literal):
            c = literal[i]
            if c == '\\' and i + 1 < len(literal):
                nxt = literal[i + 1]
                if nxt in '()\\':
                    raw.append(ord(nxt))
                    i += 2
                    continue
                if nxt == 'n':
                    raw.append(10)
                    i += 2
                    continue
                if nxt == 'r':
                    raw.append(13)
                    i += 2
                    continue
                if nxt == 't':
                    raw.append(9)
                    i += 2
                    continue
                if nxt.isdigit():
                    octal = literal[i + 1:i + 4]
                    raw.append(int(octal, 8) & 0xFF)
                    i += 4
                    continue
                raw.append(ord(nxt))
                i += 2
                continue
            raw.append(ord(c) & 0xFF)
            i += 1

        for b in raw:
            out.append(mapping.get(b, ''))
        out.append(' ')
    return ''.join(out)


def main() -> None:
    path = sys.argv[1] if len(sys.argv) > 1 else (
        '/Users/cheypunova/Downloads/AI DJ — Build Brief for Max.pdf'
    )
    data = open(path, 'rb').read()
    streams = inflate_streams(data)

    # Every ToUnicode CMap in the file, merged. The subset fonts in a
    # Skia PDF often share a mapping for the ASCII range.
    mapping = {}
    for s in streams:
        if b'beginbfchar' in s or b'beginbfrange' in s:
            mapping.update(parse_tounicode(s))

    if not mapping:
        print('no ToUnicode CMap found; the PDF has no extractable text')
        raise SystemExit(1)

    print('the CMap has %d glyphs' % len(mapping))

    chunks = []
    for s in streams:
        if b'beginbfchar' in s or b'beginbfrange' in s:
            continue
        if b'Tj' in s or b'TJ' in s:
            chunks.append(decode_text(s, mapping))

    text = '\n'.join(chunks)
    text = re.sub(r'[ \t]{2,}', ' ', text)
    text = re.sub(r'\n{3,}', '\n\n', text)

    out_path = '/tmp/brief_text.txt'
    with open(out_path, 'w', encoding='utf-8') as fh:
        fh.write(text)
    print('wrote %s (%d characters)' % (out_path, len(text)))


if __name__ == '__main__':
    main()
