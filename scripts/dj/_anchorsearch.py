#!/usr/bin/env python3
"""
THE ANCHOR SEARCH, PRINTED.

The grid fit now tries each of the first 12 beats as the origin and
keeps the one with the smallest residual. This prints what it sees for
each candidate, so the choice is visible.

Run: python3 scripts/dj/_anchorsearch.py
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from engine import analysis  # noqa: E402
from engine.table import read_table  # noqa: E402

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def main() -> None:
    tracks = read_table(os.path.join(DEST, 'track_table.json'))
    track = [t for t in tracks if 'Take_211' in t.track_id][0]

    mono = analysis.decode_to_mono(track.path)
    beats, _ = analysis.track_beats_and_downbeats(mono)
    bpm = analysis.tempo_from_beats([float(b) for b in beats])
    period = 60.0 / bpm
    arr = np.asarray(beats, dtype=float)

    print('=== THE CANDIDATE ANCHORS ===')
    print('  the tempo %.3f, the period %.4f s' % (bpm, period))
    print('')
    print('  %-4s %10s %12s %12s %12s'
          % ('idx', 'beat', 'residual', 'the first', 'the best'))
    print('  ' + '-' * 58)

    for index in range(14):
        offset = float(arr[index])
        residuals = ((arr - offset + period / 2) % period) - period / 2
        residual = float(np.sqrt(np.mean(residuals ** 2)))
        # The residual over the beats FROM this anchor.
        tail = ((arr[index:] - offset + period / 2) % period) - period / 2
        tail_residual = float(np.sqrt(np.mean(tail ** 2)))
        print('  %-4d %10.4f %12.2f %12.2f %12.2f'
              % (index, offset, residual * 1000.0, tail_residual * 1000.0,
                 0.0))
    print('')

    print('=== THE WINNER, AND WHERE THE PHASE LANDS ===')
    grid = analysis.fit_constant_tempo_grid([float(b) for b in beats], bpm)
    print('  the grid origin: %.4f s' % grid.phase_offset_s)
    print('  the residual   : %.2f ms' % grid.residual_ms)
    print('  the truth first downbeat: %.4f s' % track.truth_downbeat_s)
    print('  the difference: %+.1f ms'
          % ((grid.phase_offset_s - track.truth_downbeat_s) * 1000.0))
    print('')


if __name__ == '__main__':
    main()
