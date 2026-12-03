#!/usr/bin/env python3
"""
WHAT DOES THE MUSIC-START DETECTOR SEE?

The anchor fix depends on find_music_start() returning the time the
music begins. On the candombe track the music starts at 3.41 s, so
the detector must return about that.

This prints the detector's value and the RMS envelope it works from,
so the threshold can be seen.

Run: python3 scripts/dj/_musicstart.py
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
        print('=' * 70)
        print('%s' % track.track_id)
        print('  the truth first beat: %.4f s' % track.truth_beats[0])
        print('  the truth first downbeat: %.4f s' % track.truth_downbeat_s)
        print('')

        mono = analysis.decode_to_mono(track.path)
        detected = analysis.find_music_start(mono, analysis.ANALYSIS_SAMPLE_RATE)
        print('  find_music_start returns: %s'
              % ('None' if detected is None else '%.4f s' % detected))
        print('')

        # The RMS envelope it works from.
        window = max(1, int(analysis.ANALYSIS_SAMPLE_RATE * 20.0 / 1000.0))
        frames = mono.size // window
        rms = np.sqrt(np.mean(
            mono[:frames * window].reshape(frames, window) ** 2, axis=1
        ))
        head = min(frames, int(analysis.ANALYSIS_SAMPLE_RATE * 2.0 / window))
        floor = float(np.percentile(rms[:head], 10.0))
        peak = float(np.max(rms))
        print('  the noise floor (p10 of the first 2 s): %.6f' % floor)
        print('  the peak: %.6f' % peak)
        print('  the peak is %.1f times the floor' % (peak / floor if floor else 0))
        threshold = floor + 0.10 * (peak - floor)
        print('  the threshold used: %.6f' % threshold)
        print('')
        print('  the RMS of the first 40 windows (400 ms):')
        print('   %s' % [round(float(v), 5) for v in rms[:40]])
        print('')
        # Which window does the first crossing fall in?
        for index in range(frames):
            if rms[index] > threshold:
                print('  the first window over the threshold: %d at %.4f s'
                      % (index, index * window / analysis.ANALYSIS_SAMPLE_RATE))
                break
        print('')


if __name__ == '__main__':
    main()
