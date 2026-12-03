#!/usr/bin/env python3
"""
THE SMOOTHED LEVEL, AND WHERE THE THRESHOLD SITS.

The music-start detector now returns None for the candombe track,
which means the smoothed level never crosses the threshold. This
prints the smoothed level, the floor and the threshold so the
numbers are visible rather than guessed at.

Run: python3 scripts/dj/_smoothed.py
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
    sr = analysis.ANALYSIS_SAMPLE_RATE
    window = max(1, int(sr * 20.0 / 1000.0))
    frames = mono.size // window
    rms = np.sqrt(np.mean(
        mono[:frames * window].reshape(frames, window) ** 2, axis=1
    ))

    smooth_frames = max(1, int(0.5 * sr / window))
    kernel = np.ones(smooth_frames) / smooth_frames
    smoothed = np.convolve(rms, kernel, mode='same')

    head = min(frames, int(sr * 2.0 / window))
    floor = float(np.percentile(smoothed[:head], 10.0))
    peak = float(np.percentile(smoothed, 90.0))
    threshold = floor * 8.0
    if threshold >= peak:
        threshold = floor + 0.02 * (peak - floor)

    print('=== THE SMOOTHED LEVEL, FIRST 400 WINDOWS (8 s) ===')
    print('  the noise floor : %.6f' % floor)
    print('  the p90 peak    : %.6f' % peak)
    print('  the threshold   : %.6f' % threshold)
    print('')
    for start in range(0, min(400, frames), 20):
        chunk = smoothed[start:start + 20]
        times = ' '.join('%.2f' % ((start + i) * window / sr) for i in
                         range(0, len(chunk), 5))
        values = ' '.join('%.4f' % v for v in chunk[::5])
        print('  t=%s   %s' % (times, values))
    print('')

    crossings = [i for i in range(frames) if smoothed[i] > threshold]
    print('  the windows over the threshold: %d' % len(crossings))
    if crossings:
        print('  the first one: %d at %.4f s'
              % (crossings[0], crossings[0] * window / sr))
    print('  the truth first beat: %.4f s' % track.truth_beats[0])
    print('')


if __name__ == '__main__':
    main()
