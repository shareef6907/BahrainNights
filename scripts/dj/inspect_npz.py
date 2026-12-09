#!/usr/bin/env python3
"""
WHAT IS INSIDE THE BEAT THIS! ARCHIVES?

The gtzan archive holds ONE file, gtzan.npz, 384 MB. That is not a
set of WAVs - it is the "Beat This!" precomputed format: mel
spectrograms plus the annotations, rather than audio.

This prints what is actually in it, so it is known whether the
spectrograms can be used for a beatgrid measurement or whether the
raw audio is needed.

A spectrogram CAN measure a beatgrid: the beat positions in the
spectrogram frame coordinates are the annotation, and the phase
question is about the ONSET, which is visible in the spectrogram. But
it is a different measurement from the one on raw audio, and it
cannot be mixed with the raw-audio numbers.

Usage: python3 scripts/dj/inspect_npz.py [archive path]
"""
from __future__ import annotations

import os
import sys

import numpy as np

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def main() -> None:
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        DEST, 'beat_this_gtzan', 'gtzan.npz'
    )
    if not os.path.exists(path):
        print('not found: %s' % path)
        raise SystemExit(1)

    print('=== %s ===' % path)
    print('  the size : %d bytes (%.1f MB)'
          % (os.path.getsize(path), os.path.getsize(path) / 1048576.0))
    print('')

    with np.load(path, allow_pickle=True) as data:
        keys = list(data.keys())
        print('  THE ARRAYS: %d' % len(keys))
        print('')
        for key in keys[:20]:
            value = data[key]
            shape = getattr(value, 'shape', None)
            dtype = getattr(value, 'dtype', None)
            print('    %-34s %-18s %s'
                  % (key[:34], str(shape)[:18], str(dtype)[:14]))
            # If it is an object array of arrays, look inside.
            if shape is not None and shape == () :
                try:
                    inner = value.item()
                    if isinstance(inner, (list, tuple)):
                        print('        %d items, the first is %s'
                              % (len(inner), type(inner[0]).__name__
                                 if inner else '?'))
                except Exception:
                    pass
        print('')

        # The per-track structure, if there is one.
        for key in keys:
            value = data[key]
            if getattr(value, 'ndim', 0) == 0:
                try:
                    inner = value.item()
                except Exception:
                    continue
                if isinstance(inner, dict):
                    print('  THE KEY %r IS A DICT with %d entries'
                          % (key, len(inner)))
                    names = list(inner.keys())[:6]
                    print('    the first keys: %s' % names)
                    first = inner[names[0]]
                    print('    the first value: %s %s'
                          % (type(first).__name__,
                             getattr(first, 'shape', '')))
                    break


if __name__ == '__main__':
    main()
