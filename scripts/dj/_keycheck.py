#!/usr/bin/env python3
"""
WHY IS THE KEY DETECTION RETURNING NOTHING?

The measurement shows every key as a failure, with the detected key
being None. Two possibilities: the detector is not running, or the
annotation parser is failing. The per-track records say the TRUTH key
could not be parsed - "G minor aeolian | Bb major" is not handled by
the parser - so the truth parsing is broken.

But the detected key is also None, so the detector is not producing a
result either. This prints both sides.

Run: python3 scripts/dj/_keycheck.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from engine import analysis  # noqa: E402
from engine.table import read_table  # noqa: E402

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def main() -> None:
    tracks = read_table(os.path.join(DEST, 'track_table.json'))
    tracks = [t for t in tracks if t.truth_key][:4]

    for track in tracks:
        print('=' * 70)
        print('%s' % track.track_id)
        print('  the truth key    : %r' % track.truth_key)
        print('')

        # The detector on its own.
        try:
            info = analysis.detect_key(track.path)
            print('  the detected key : %r' % info.key)
            print('  the scale        : %r' % info.scale)
            print('  the camelot      : %r' % info.camelot)
            print('  the confidence   : %r' % info.confidence)
        except Exception as error:
            print('  THE DETECTOR RAISED: %s: %s'
                  % (type(error).__name__, error))
        print('')

    # The distinct annotation shapes, because the parser has to handle
    # all of them.
    print('=' * 70)
    print('=== THE DISTINCT ANNOTATION SHAPES ===')
    all_tracks = read_table(os.path.join(DEST, 'track_table.json'))
    keys = [t.truth_key for t in all_tracks if t.truth_key]
    shapes = {}
    for key in keys:
        # The shape is the key with the note letters removed.
        shape = ''.join(
            ch for ch in key if not ch.isalpha() or ch.isupper()
        )
        shapes.setdefault(shape, []).append(key)
    for shape in sorted(shapes, key=lambda s: -len(shapes[s]))[:14]:
        examples = shapes[shape][:3]
        print('  %5d  %-26s e.g. %s'
              % (len(shapes[shape]), repr(shape), examples))
    print('')
    print('  the total keys: %d, the distinct: %d' % (len(keys), len(set(keys))))


if __name__ == '__main__':
    main()
