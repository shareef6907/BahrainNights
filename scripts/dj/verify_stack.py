#!/usr/bin/env python3
"""
Prove the DJ analyser stack actually runs on this machine.

The gate on the whole project is beatgrid accuracy, so the analyser stack
has to WORK, not just import. This loads madmom's two processors and runs
them over a synthetic click track, so a broken environment is caught here
rather than three phases later.

madmom's API, verified against the installed source:

  - RNNDownBeatProcessor() takes no arguments. Its output is a 2-column
    array at 100 frames per second: column 0 is the DOWNBEAT probability,
    column 1 is the BEAT probability.

  - DBNDownBeatTrackingProcessor(beats_per_bar, min_bpm, max_bpm, ...,
    fps) takes the FULL 2-column activation array and returns an array of
    shape (num_beats, 2): column 0 is the beat POSITION IN SECONDS and
    column 1 is the beat number within the bar (1..beats_per_bar).

    From the installed docstring:
        "beats : numpy array, shape (num_beats, 2)
                 Detected (down-)beat positions [seconds] and beat numbers."

    Passing only the beat column fails with "axis 1 is out of bounds"
    inside madmom's HMM.

Run: python3 scripts/dj/verify_stack.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import boot  # noqa: E402,F401  (must be first)

import numpy as np  # noqa: E402


def main() -> None:
    print('=== THE ANALYSER STACK ===')
    print('')

    import madmom
    from madmom.features.downbeats import (
        DBNDownBeatTrackingProcessor,
        RNNDownBeatProcessor,
    )

    print('  madmom                       :', getattr(madmom, '__version__', '?'))
    print('  RNNDownBeatProcessor         : OK')
    print('  DBNDownBeatTrackingProcessor : OK')
    print('')

    # A synthetic 4-on-the-floor click track at 120 BPM.
    sr = 44100
    bpm = 120.0
    duration = 8.0
    n = int(sr * duration)
    audio = np.zeros(n, dtype=np.float32)
    period = int(sr * 60.0 / bpm)
    click = np.sin(2 * np.pi * np.arange(400) * 1000.0 / sr).astype(np.float32)
    for start in range(0, n - 400, period):
        audio[start : start + 400] += click
    audio += np.random.RandomState(0).randn(n).astype(np.float32) * 0.001

    expected_beats = int(duration * bpm / 60)
    print('=== A SYNTHETIC CLICK TRACK ===')
    print('  sample rate     :', sr)
    print('  bpm             :', bpm)
    print('  duration        :', duration, 's')
    print('  expected beats  :', expected_beats)
    print('')

    act = RNNDownBeatProcessor()
    probs = act(audio)
    print('  RNNDownBeatProcessor output shape:', probs.shape, '(frames x [downbeat, beat])')
    print('')

    tracker = DBNDownBeatTrackingProcessor(
        beats_per_bar=4, min_bpm=80.0, max_bpm=180.0, fps=100
    )
    beats = tracker(probs)
    print('  DBNDownBeatTrackingProcessor output shape:', beats.shape, '(num_beats x [seconds, beat-in-bar])')
    print('')

    beat_times = beats[:, 0]
    beat_numbers = beats[:, 1].astype(int)
    detected = len(beat_times)
    downbeats = int(np.sum(beat_numbers == 1))

    print('  beats detected    :', detected, ' (expected ~%d)' % expected_beats)
    print('  downbeats (bar 1) :', downbeats)
    print('')

    if detected > 2:
        intervals = np.diff(beat_times)
        median = float(np.median(intervals))
        print('  median beat interval: %.4f s  ->  %.2f BPM' % (median, 60.0 / median))
        print('')
        print('  the first 6 beats (seconds, beat-in-bar):')
        for i in range(min(6, detected)):
            print('    %8.4f s   bar beat %d' % (beat_times[i], beat_numbers[i]))
        print('')
        first_downbeat = float(beat_times[beat_numbers == 1][0])
        print('  the DOWNBEAT is the first beat with bar number 1:')
        print('    %.4f s' % first_downbeat)
        print('    (a 120 BPM track starts on a downbeat at t=0, so this must be ~0)')
        print('')

    print('  THE STACK RUNS.')


if __name__ == '__main__':
    main()
