#!/usr/bin/env python3
"""
READ THE BRIEF PDF WITH pypdf.

Usage: python3 scripts/dj/pdf_text.py <pdf path> [page number]
"""
import sys

try:
    from pypdf import PdfReader
except ImportError:
    print('pypdf is not installed. Install it with:')
    print('  .venv-aidj/bin/pip install pypdf')
    raise SystemExit(2)


def main() -> None:
    path = sys.argv[1]
    reader = PdfReader(path)
    print('=== %s ===' % path)
    print('pages: %d' % len(reader.pages))
    print('')

    if len(sys.argv) > 2:
        # One page, or a range.
        spec = sys.argv[2]
        if '-' in spec:
            lo, hi = spec.split('-', 1)
            pages = range(int(lo) - 1, int(hi))
        else:
            pages = [int(spec) - 1]
        for index in pages:
            if index < 0 or index >= len(reader.pages):
                continue
            print('--- PAGE %d ---' % (index + 1))
            print(reader.pages[index].extract_text())
            print('')
    else:
        for index, page in enumerate(reader.pages):
            print('--- PAGE %d ---' % (index + 1))
            print(page.extract_text())
            print('')


if __name__ == '__main__':
    main()
