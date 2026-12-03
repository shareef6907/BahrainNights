#!/usr/bin/env python3
"""
THE ANCHORING BUG, PROVEN.

The beat alignment errors on the candombe track are:

    -2484.1, -1901.2, -1270.5, -634.1, -13.1, -14.1, -8.1, -6.9, ...

The first four are about 634 ms apart - which is one beat at 98 BPM
(608 ms) - and then it snaps into alignment.

So the detector's grid is RIGHT from beat 5 onward, but its FIRST
four beats are somewhere else entirely: a group of beats before the
music starts, which the grid origin was anchored on.

The grid origin is the FIRST TRACKED BEAT. If the tracker emits a
few spurious beats before the music starts - which it does on a
recording that begins with a pickup or a silence - then the whole
grid is anchored on the wrong place.

This prints the detected beats against the truth beats at the start of
the track, so the anchor is visible.

Run: python3 scripts/dj/_anchor.py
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
    tracks = [t for t in tracks if t.source_dataset == 'candombe']

    for track in tracks:
        print('=' * 76)
        print('%s   the truth bpm %.3f' % (track.track_id, track.truth_bpm or 0))
        print('=' * 76)

        mono = analysis.decode_to_mono(track.path)
        beats, downbeats = analysis.track_beats_and_downbeats(mono)

        truth = np.asarray(track.truth_beats, dtype=float)
        print('')
        print('  the DETECTED beats, first 14:')
        for index, beat in enumerate(beats[:14]):
            nearest = int(np.argmin(np.abs(truth - float(beat))))
            print('    %2d  %10.4f s   the nearest truth beat is %3d at %10.4f  (%+8.1f ms)'
                  % (index, float(beat), nearest, truth[nearest],
                     (float(beat) - truth[nearest]) * 1000.0))
        print('')
        print('  the TRUTH beats, first 8: %s'
              % [round(float(t), 4) for t in truth[:8]])
        print('')

        # How many detected beats fall BEFORE the first truth beat?
        before = sum(1 for b in beats if float(b) < truth[0])
        print('  the detected beats before the first truth beat: %d of %d'
              % (before, len(beats)))
        print('')

        # THE GRID ORIGIN IS THE FIRST TRACKED BEAT.
        bpm = analysis.tempo_from_beats([float(b) for b in beats])
        grid = analysis.fit_constant_tempo_grid([float(b) for b in beats], bpm)
        print('  the grid origin (the first tracked beat): %.4f s'
              % grid.phase_offset_s)
        print('  the grid residual                        : %.2f ms'
              % grid.residual_ms)
        print('  the truth first downbeat                 : %.4f s'
              % track.truth_downbeat_s)
        print('')

        # THE FIX, MEASURED: anchor the grid on the first beat that
        # is INSIDE the music, not the first beat the tracker emitted.
        print('  IF THE GRID WERE ANCHORED ON THE FIRST BEAT AT OR AFTER')
        print('  THE FIRST TRUTH BEAT:')
        for candidate_index, candidate in enumerate(beats):
            if float(candidate) >= truth[0] - 0.05:
                print('    that is detected beat %d at %.4f s'
                      % (candidate_index, float(candidate)))
                offset = float(candidate) - truth[0]
                print('    the offset from the truth downbeat: %+.1f ms'
                      % (offset * 1000.0))
                # The residual with THAT anchor.
                b = np.asarray(beats, dtype=float)
                period = 60.0 / bpm
                residuals = ((b - float(candidate) + period / 2) % period) - period / 2
                print('    the grid residual with that anchor: %.2f ms'
                      % (float(np.sqrt(np.mean(residuals ** 2))) * 1000.0))
                break
        print('')


if __name__ == '__main__':
    main()
