#!/usr/bin/env python3
"""
DIAGNOSE THE BEATGRID.

The gate showed three symptoms on clean synthetic tracks:
  - the BPM is off by about 1
  - the downbeat is off by about one beat
  - the grid residual is 70 ms, which is far too high for a click track

This prints the raw beat positions, the raw downbeat positions, the
implied intervals and the grid fit, so the cause is visible rather than
guessed at.

Run: python3 scripts/dj/diagnose_beatgrid.py <file.wav>
"""
import os
import sys

import numpy as np

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)

from engine import analysis  # noqa: E402


def main() -> None:
    path = sys.argv[1] if len(sys.argv) > 1 else \
        'tests/fixtures/generated/four_on_the_floor.wav'
    path = os.path.abspath(path)

    print('=== DIAGNOSING', os.path.basename(path), '===')
    print('')

    mono = analysis.decode_to_mono(path)
    print('  samples        :', mono.size)
    print('  duration       : %.3f s' % (mono.size / analysis.ANALYSIS_SAMPLE_RATE))
    print('  peak amplitude : %.4f' % float(np.max(np.abs(mono))))
    print('  rms            : %.6f' % float(np.sqrt(np.mean(mono ** 2))))
    print('')

    beats, downbeats = analysis.track_beats_and_downbeats(mono)
    print('  beats detected    :', len(beats))
    print('  downbeats detected:', len(downbeats))
    print('')

    print('  the first 16 raw beat times (seconds):')
    for i in range(min(16, len(beats))):
        print('    %9.4f' % beats[i])
    print('')

    if len(beats) > 2:
        intervals = np.diff(beats)
        print('  the first 15 raw intervals (seconds):')
        for i in range(min(15, len(intervals))):
            print('    %9.4f  -> %8.3f BPM' % (intervals[i], 60.0 / intervals[i]))
        print('')
        print('  median interval : %.6f s -> %.4f BPM'
              % (float(np.median(intervals)), 60.0 / float(np.median(intervals))))
        print('  mean interval   : %.6f s -> %.4f BPM'
              % (float(np.mean(intervals)), 60.0 / float(np.mean(intervals))))
        print('  interval stdev  : %.6f s' % float(np.std(intervals)))
        print('')

    print('  the first 8 raw downbeat times (seconds):')
    for i in range(min(8, len(downbeats))):
        print('    %9.4f' % downbeats[i])
    print('')

    # The beat numbers madmom assigned.
    from madmom.features.downbeats import (
        DBNDownBeatTrackingProcessor,
        RNNDownBeatProcessor,
    )

    activation = RNNDownBeatProcessor()(mono)
    tracker = DBNDownBeatTrackingProcessor(
        beats_per_bar=4, min_bpm=analysis.MIN_BPM,
        max_bpm=analysis.MAX_BPM, fps=100
    )
    tracked = tracker(activation)
    print('  the first 12 tracked beats (seconds, beat-in-bar):')
    for i in range(min(12, len(tracked))):
        print('    %9.4f   bar beat %d' % (tracked[i, 0], int(tracked[i, 1])))
    print('')

    bpm = analysis.tempo_from_beats([float(b) for b in beats])
    print('  tempo from the median interval : %.4f BPM' % bpm)
    corrected, method = analysis.correct_octave(bpm, [float(b) for b in beats])
    print('  after octave correction        : %.4f BPM  (%s)' % (corrected, method))
    print('')
    grid = analysis.fit_constant_tempo_grid([float(b) for b in beats], corrected)
    print('  grid fit residual              : %.2f ms' % grid.residual_ms)
    print('  grid phase offset              : %.4f s' % grid.phase_offset_s)
    print('')


if __name__ == '__main__':
    main()
