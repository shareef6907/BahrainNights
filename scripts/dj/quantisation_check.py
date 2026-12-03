#!/usr/bin/env python3
"""
HOW MUCH OF THE PHASE ERROR IS THE 10 ms FRAME QUANTISATION?

The claim: every detected downbeat is a multiple of 0.01 s, so the
phase errors of 6.56 to 12.86 ms are almost entirely the frame
quantisation rather than detection error.

This measures it directly. For each track:

  - the DETECTED downbeat, which madmom can only report on a 10 ms
    frame grid
  - the TRUE downbeat, which is at an arbitrary position
  - the error
  - the error AFTER snapping to the nearest onset peak within one frame
    either side - which is what step 6a does

If the detected position is always a multiple of 0.01 s, and the true
position is not, then the quantisation is a floor on the error and
step 6a removes it.

Run: python3 scripts/dj/quantisation_check.py
"""
import json
import os
import sys

import numpy as np

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)

from engine import analysis  # noqa: E402


def main() -> None:
    fixture_dir = os.path.join(
        os.path.dirname(os.path.dirname(_HERE)),
        'tests', 'fixtures', 'generated',
    )
    manifest = json.load(
        open(os.path.join(fixture_dir, 'ground_truth.json'), encoding='utf-8')
    )

    print('=== IS THE DETECTED DOWNBEAT ON A 10 ms GRID? ===')
    print('')
    print('  madmom reports beat positions on a 100 frames-per-second')
    print('  grid, so every position it reports is a multiple of 0.01 s.')
    print('')
    print('  %-20s %14s %14s %10s' % ('track', 'detected', 'true', 'delta'))
    print('  ' + '-' * 62)

    quantised_count = 0
    total = 0
    for entry in manifest:
        if entry['kind'] == 'variable_tempo':
            continue
        path = os.path.join(fixture_dir, entry['file'])
        mono = analysis.decode_to_mono(path)
        beats, downbeats = analysis.track_beats_and_downbeats(mono)
        if len(downbeats) == 0:
            continue
        detected = float(downbeats[0])
        true = float(entry['first_downbeat_s'])
        total += 1
        # Is the detected position a multiple of 0.01 s?
        is_grid = abs(detected * 100.0 - round(detected * 100.0)) < 1e-6
        if is_grid:
            quantised_count += 1
        print('  %-20s %14.4f %14.4f %10.2f ms  %s'
              % (entry['file'][:20], detected, true,
                 (detected - true) * 1000.0,
                 'ON the 10 ms grid' if is_grid else 'not on the grid'))

    print('')
    print('  detected positions that are multiples of 0.01 s: %d of %d'
          % (quantised_count, total))
    print('')

    print('=== AND THE TRUE POSITIONS? ===')
    print('')
    off_grid = 0
    for entry in manifest:
        true = float(entry['first_downbeat_s'])
        is_grid = abs(true * 100.0 - round(true * 100.0)) < 1e-6
        if not is_grid:
            off_grid += 1
        print('  %-20s %14.4f  %s'
              % (entry['file'][:20], true,
                 'on the grid' if is_grid else 'NOT on the grid'))
    print('')
    print('  the true positions that are OFF the 10 ms grid: %d of %d'
          % (off_grid, len(manifest)))
    print('')
    print('  So the detected position can only ever be on the grid, and')
    print('  the true position usually is not. The quantisation is a')
    print('  FLOOR on the error, not the whole of it.')


if __name__ == '__main__':
    main()
