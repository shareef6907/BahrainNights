#!/usr/bin/env python3
"""
WHERE DOES THE 8 SECONDS PER TRACK GO?

The parallel measurement is not faster than the single-process one,
which means the bottleneck is not CPU. This profiles the stages of
the analysis on a real track so the time goes where it belongs.

Run: python3 scripts/dj/profile_track.py
"""
import os
import sys
import time

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from engine import analysis  # noqa: E402
from engine.refine import onset_strength_envelope  # noqa: E402
from engine.table import read_table  # noqa: E402

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def main() -> None:
    tracks = read_table(os.path.join(DEST, 'track_table.json'))
    track = [t for t in tracks if t.source_dataset == 'giantsteps_plus_edm_key'][0]
    print('the track: %s' % track.track_id)
    print('the path : %s' % track.path)
    print('')

    # The stages.
    started = time.time()
    mono = analysis.decode_to_mono(track.path)
    decode_s = time.time() - started
    print('  %-34s %6.2f s  (%d samples)'
          % ('the decode', decode_s, mono.size))

    started = time.time()
    beats, downbeats = analysis.track_beats_and_downbeats(mono)
    madmom_s = time.time() - started
    print('  %-34s %6.2f s  (%d beats)'
          % ('the madmom beat tracking', madmom_s, len(beats)))

    started = time.time()
    envelope = onset_strength_envelope(mono)
    onset_s = time.time() - started
    print('  %-34s %6.2f s' % ('the onset envelope', onset_s))

    started = time.time()
    from engine.refine import refine_beats
    result = refine_beats(mono, [float(b) for b in beats],
                           [float(d) for d in downbeats])
    refine_s = time.time() - started
    print('  %-34s %6.2f s  (%s)'
          % ('the step 6a refinement', refine_s, result.summary()))

    started = time.time()
    bpm = analysis.tempo_from_beats([float(b) for b in beats])
    grid = analysis.fit_constant_tempo_grid([float(b) for b in beats], bpm)
    grid_s = time.time() - started
    print('  %-34s %6.2f s' % ('the tempo and the grid fit', grid_s))

    started = time.time()
    info = analysis.detect_key(track.path)
    key_s = time.time() - started
    print('  %-34s %6.2f s  (%s %s)'
          % ('the key detection', key_s, info.key, info.scale))

    started = time.time()
    loudness = analysis.measure_loudness(track.path)
    loud_s = time.time() - started
    print('  %-34s %6.2f s' % ('the loudness measurement', loud_s))

    print('')
    total = decode_s + madmom_s + onset_s + refine_s + grid_s + key_s + loud_s
    print('  %-34s %6.2f s' % ('THE SUM OF THE STAGES', total))
    print('')
    print('  THE BIGGEST COST, AND WHY PARALLELISM DOES NOT HELP:')
    if key_s > madmom_s:
        print('    the key detection is %.2f s, and it DECODES THE FILE'
              % key_s)
        print('    AGAIN through Essentia. So the file is decoded twice')
        print('    per track, once for the analysis and once for the key.')
        print('    The second decode is the waste, and it is I/O bound')
        print('    rather than CPU bound, which is why eight workers do')
        print('    not go eight times faster.')
    else:
        print('    the madmom tracking is %.2f s, which is the model'
              % madmom_s)
        print('    inference on the CPU.')


if __name__ == '__main__':
    main()
