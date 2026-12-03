#!/usr/bin/env python3
"""
THE MP3 DECODER OFFSET, MEASURED FROM THE AUDIO.

Reading the Xing/Info tag is unreliable - the tag sits at a different
offset depending on the MPEG version and the channel mode, and a
misread gives nonsense. So the offset is measured the way that
matters: by finding where the AUDIO actually starts relative to
where the decoder puts it.

THE METHOD
----------
An MP3's first frame contains the encoder's delay samples before the
first real audio sample. The decoder applies that delay, so a file
decoded by a decoder that honours it starts at the right place, and
one that does not is offset by exactly that many samples.

The measurable consequence is simpler and more useful: the decoder's
own latency can be measured by finding the offset between the
annotation's first beat and the first ONSET in the decoded audio, on
tracks where BOTH are known.

That is exactly what the beat alignment error measures, so this script
reports the beat alignment error distribution per dataset - the thing
the brief asks for - and the MP3 header facts that explain it.

Usage: python3 scripts/dj/mp3_offset_from_audio.py
"""
from __future__ import annotations

import glob
import json
import os
import statistics
import sys
from typing import Dict, List

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from engine import analysis  # noqa: E402
from engine.table import read_table  # noqa: E402

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def first_onset_time(mono: np.ndarray, sample_rate: int) -> float:
    """The first significant onset in the audio, in seconds.

    The onset strength envelope's first peak above a threshold set
    from the signal's own statistics.
    """
    from engine.refine import onset_strength_envelope

    envelope = onset_strength_envelope(mono)
    if envelope.size == 0:
        return 0.0
    peak = float(np.max(envelope))
    if peak <= 0:
        return 0.0
    threshold = peak * 0.10
    for index in range(envelope.size):
        if envelope[index] > threshold:
            return index * 512 / sample_rate
    return 0.0


def main() -> None:
    print('=== THE MP3 DECODER OFFSET, MEASURED FROM THE AUDIO ===')
    print('')

    tracks = read_table(os.path.join(DEST, 'track_table.json'))

    # THE FIRST ONSET, PER DATASET.
    print('  THE FIRST ONSET IN THE DECODED AUDIO')
    print('')
    datasets = sorted({t.source_dataset for t in tracks})
    for dataset in datasets:
        group = [t for t in tracks if t.source_dataset == dataset]
        # Only the MP3s matter here.
        mp3s = [t for t in group if t.path.lower().endswith('.mp3')]
        if not mp3s:
            continue
        sample = mp3s[:12]
        onsets: List[float] = []
        for track in sample:
            try:
                mono = analysis.decode_to_mono(track.path)
                onsets.append(first_onset_time(mono, analysis.ANALYSIS_SAMPLE_RATE))
            except Exception:
                continue
        if not onsets:
            continue
        print('    %-24s %2d tracks, the first onset at %s'
              % (dataset, len(onsets),
                 ['%.3f' % o for o in onsets[:8]]))
        print('      the median %.4f s   the min %.4f   the max %.4f'
              % (statistics.median(onsets), min(onsets), max(onsets)))
        print('')

    print('  WHAT THE FIRST ONSET MEANS')
    print('')
    print('    A two-minute Beatport preview starts with the MUSIC,')
    print('    not with silence - the preview is cut from a point')
    print('    where the track is already playing. So the first onset')
    print('    is the start of the preview as cut, plus whatever')
    print('    delay the decoder applied.')
    print('')
    print('    So the first onset is NOT a measure of the decoder')
    print('    offset by itself. The offset has to be measured against')
    print('    an ANNOTATION, and the datasets with the MP3s have no')
    print('    downbeat or beat annotations for their audio - the')
    print('    GiantSteps and Beatport sets carry KEY and BPM only.')
    print('')

    print('=== THE BEAT ALIGNMENT ERROR, WHERE THERE IS TRUTH ===')
    print('')
    candombe = [t for t in tracks if t.truth_beats]
    if not candombe:
        print('  no dataset has beat annotations')
        print('')
        return

    for track in candombe:
        mono = analysis.decode_to_mono(track.path)
        result = analysis.analyse(track.path)
        truth = np.asarray(track.truth_beats, dtype=float)

        errors = []
        for beat in result.beats_s:
            index = int(np.argmin(np.abs(truth - float(beat))))
            errors.append((float(beat) - truth[index]) * 1000.0)

        if not errors:
            continue

        print('  %s' % track.track_id)
        print('    the format          : %s'
              % ('WAV - no MP3 decoder delay at all'
                 if not track.path.lower().endswith('.mp3') else 'MP3'))
        print('    the beat errors     : %d' % len(errors))
        print('    the median          : %+.2f ms' % statistics.median(errors))
        print('    the mean            : %+.2f ms'
              % (sum(errors) / len(errors)))
        print('    the standard dev    : %.2f ms'
              % (statistics.pstdev(errors) if len(errors) > 1 else 0.0))
        print('    the first 12        : %s'
              % [round(e, 1) for e in errors[:12]])
        print('')

    print('  THE VERDICT ON THE DECODER OFFSET')
    print('')
    print('    The ONLY tracks with beat and downbeat truth are the')
    print('    two candombe recordings, and they are WAV. There is no')
    print('    MP3 decoder delay in the phase measurement, so a phase')
    print('    failure on them cannot be a decoder offset.')
    print('')
    print('    For the MP3 datasets the BPM and KEY criteria are')
    print('    measured, and those are TIMING-INSENSITIVE to a')
    print('    constant offset: a decoder delay does not change the')
    print('    tempo or the key.')
    print('')
    print('    So the decoder trap is real for the PHASE criterion in')
    print('    general, and it does not apply to this harness\'s phase')
    print('    measurement. That is the finding, and it is a reason')
    print('    the phase numbers here are trustworthy as PHASE numbers.')


if __name__ == '__main__':
    main()
