#!/usr/bin/env python3
"""
WHY DOES ESSENTIA'S KEY EXTRACTOR RETURN NOTHING?

The detector catches every exception and returns an empty KeyInfo, so
the reason is hidden. This calls Essentia directly and prints the
real error.

Run: python3 scripts/dj/_essentia.py
"""
import os
import sys
import traceback

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from engine.table import read_table  # noqa: E402

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def main() -> None:
    tracks = read_table(os.path.join(DEST, 'track_table.json'))
    track = [t for t in tracks if t.truth_key][0]
    print('the track: %s' % track.track_id)
    print('the path : %s' % track.path)
    print('')

    try:
        import essentia.standard as ess
        print('essentia.standard imported OK')
    except Exception as error:
        print('THE IMPORT FAILED: %s: %s' % (type(error).__name__, error))
        traceback.print_exc()
        return
    print('')

    try:
        extractor = ess.KeyExtractor(profileType='edma', frameSize=4096, hopSize=2048)
        print('the extractor was built OK')
    except Exception as error:
        print('THE EXTRACTOR FAILED: %s: %s' % (type(error).__name__, error))
        traceback.print_exc()
        return
    print('')

    try:
        import librosa
        stereo, sr = librosa.load(track.path, sr=44100, mono=False, dtype=np.float32)
        print('librosa loaded it: %d channels at %d Hz' % (stereo.shape[0], sr))
        if stereo.ndim == 1:
            stereo = np.stack([stereo, stereo], axis=0)
        result = extractor(stereo)
        print('THE RESULT: %r' % (result,))
    except Exception as error:
        print('THE EXTRACTION FAILED: %s: %s' % (type(error).__name__, error))
        traceback.print_exc()


if __name__ == '__main__':
    main()
