#!/usr/bin/env python3
"""
THE CANDOMBE PHASE ERROR, IN DETAIL.

The downbeat error is -630 ms on one track and +641 ms on the other.
Those are suspiciously close to one beat at 133 BPM (449 ms) and one
beat at 98 BPM (608 ms) - or to a whole number of beats.

Before calling it a detection failure, the question is: is the
detector picking the wrong BAR, or the wrong BEAT, or is the
ANNOTATION's downbeat somewhere else?

This prints:
  - the truth downbeats
  - the detected beats and downbeats
  - where the detected downbeat falls in the truth's bar structure
  - the error in BEATS, which tells us whether it is a bar error or
    a sub-beat error

Run: python3 scripts/dj/_candombe_phase.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from engine import analysis  # noqa: E402
from engine.table import read_table  # noqa: E402

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def main() -> None:
    tracks = read_table(os.path.join(DEST, 'track_table.json'))
    tracks = [t for t in tracks if t.source_dataset == 'candombe']

    for track in tracks:
        print('=' * 76)
        print('%s' % track.track_id)
        print('=' * 76)
        print('  the truth first downbeat : %.4f s' % track.truth_downbeat_s)
        print('  the truth beat count      : %d'
              % len(track.truth_beats or []))
        print('  the truth bpm             : %.3f' % (track.truth_bpm or 0.0))
        print('')

        result = analysis.analyse(track.path)
        print('  the detected bpm          : %.3f' % (result.bpm or 0.0))
        print('  the detected downbeat     : %.4f s'
              % (result.first_downbeat_ms / 1000.0
                 if result.first_downbeat_ms is not None else -1))
        print('  the detected beats        : %d' % len(result.beats_s))
        print('  the detected downbeats    : %d' % len(result.downbeats_s))
        print('  the grid is variable      : %s' % result.is_variable_tempo)
        if result.grid:
            print('  the grid residual         : %.2f ms' % result.grid.residual_ms)
        print('')

        if not track.truth_beats:
            print('  no truth beats')
            print('')
            continue

        truth = track.truth_beats
        period = 60.0 / (track.truth_bpm or 1.0)

        # The error in BEATS.
        detected_s = (result.first_downbeat_ms or 0) / 1000.0
        error_ms = (detected_s - track.truth_downbeat_s) * 1000.0
        print('  THE ERROR')
        print('    in milliseconds : %+.2f' % error_ms)
        print('    in beats        : %+.4f'
              % (error_ms / 1000.0 / period))
        print('    in whole beats  : %+.0f' % (error_ms / 1000.0 / period))
        print('')

        # Where the detected downbeat falls among the truth beats.
        import numpy as np
        truth_arr = np.asarray(truth, dtype=float)
        nearest = int(np.argmin(np.abs(truth_arr - detected_s)))
        print('  THE NEAREST TRUTH BEATS TO THE DETECTED DOWNBEAT')
        for offset in range(-3, 4):
            index = nearest + offset
            if 0 <= index < len(truth):
                mark = '  <== THE DETECTED DOWNBEAT' if offset == 0 else ''
                print('    beat %3d at %10.4f s  (%+8.2f ms)%s'
                      % (index, truth[index],
                         (detected_s - truth[index]) * 1000.0, mark))
        print('')

        # The truth downbeats, and the detected downbeat's position
        # among them.
        print('  THE TRUTH DOWNBEATS, first 8:')
        downbeats = []
        # Recover them from the beat list: every 4th beat from the
        # first truth downbeat is not necessarily right, so use the
        # annotated downbeat and the bar length.
        bar_length = 4 * period
        index = 0
        while index < len(truth):
            candidate = track.truth_downbeat_s + index * bar_length
            if abs(truth_arr - candidate).min() < period * 0.25:
                downbeats.append(candidate)
            index += 1
        for value in downbeats[:8]:
            print('    %.4f s' % value)
        if downbeats:
            print('')
            nearest_down = int(np.argmin(np.abs(
                np.asarray(downbeats) - detected_s)))
            print('  the detected downbeat is %d truth-bars from the first one'
                  % nearest_down)
        print('')

        # THE BEAT ALIGNMENT, which is what 6a improves.
        errors = []
        for beat in result.beats_s:
            index = int(np.argmin(np.abs(truth_arr - beat)))
            errors.append((beat - truth_arr[index]) * 1000.0)
        if errors:
            import statistics
            print('  THE BEAT ALIGNMENT ERROR, per detected beat')
            print('    the median : %+.2f ms' % statistics.median(errors))
            print('    the mean   : %+.2f ms'
                  % (sum(errors) / len(errors)))
            print('    the first 12: %s'
                  % [round(e, 1) for e in errors[:12]])
        print('')


if __name__ == '__main__':
    main()
