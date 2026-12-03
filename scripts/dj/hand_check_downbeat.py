#!/usr/bin/env python3
"""
FIND THE FIRST DOWNBEAT IN THE AUDIO, BY HAND.

The brief says: on any track where we fail, listen to the evidence
before changing code. This is the closest thing to listening that can
be done without a human ear: it renders the audio's waveform and the
onset envelope around the annotated first downbeat, so the annotation
can be CHECKED against what is physically in the file.

What it shows:
  - the waveform and the onset envelope, as a text plot
  - the annotated downbeat, marked
  - where the ONSET PEAK actually is
  - the audio's own energy before and after

If the annotated downbeat sits on an onset peak, the annotation is
right and the detector is wrong. If there is no onset there, the
annotation refers to something the audio does not contain.

Usage: python3 scripts/dj/hand_check_downbeat.py [track name]
"""
from __future__ import annotations

import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from engine import analysis  # noqa: E402
from engine.refine import onset_strength_envelope  # noqa: E402
from engine.table import read_table  # noqa: E402

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def plot(values: np.ndarray, width: int = 74, height: int = 9) -> list:
    """A text plot, one column per sample."""
    if values.size == 0:
        return []
    peak = float(np.max(np.abs(values)))
    if peak <= 0:
        peak = 1.0
    step = max(1, values.size // width)
    buckets = []
    for index in range(0, values.size, step):
        buckets.append(float(np.max(np.abs(values[index:index + step]))))
    rows = []
    for row in range(height, 0, -1):
        threshold = peak * row / height
        line = ''.join(
            '#' if value >= threshold else ' ' for value in buckets
        )
        rows.append('%5.3f |%s|' % (threshold, line))
    return rows


def main() -> None:
    wanted = sys.argv[1] if len(sys.argv) > 1 else 'csic.1995_ansina1_01'

    tracks = read_table(os.path.join(DEST, 'track_table.json'))
    matches = [t for t in tracks if wanted in t.track_id]
    if not matches:
        print('no track matching %r in the table' % wanted)
        return
    track = matches[0]

    print('=== %s ===' % track.track_id)
    print('  the audio    : %s' % track.path)
    print('  the annotated first downbeat : %.4f s' % track.truth_downbeat_s)
    print('')

    mono = analysis.decode_to_mono(track.path)
    sr = analysis.ANALYSIS_SAMPLE_RATE
    truth = track.truth_downbeat_s

    # The onset envelope, and the onset peaks around the annotation.
    envelope = onset_strength_envelope(mono)
    fps = sr / 512.0

    print('  THE ONSET PEAKS NEAR THE ANNOTATED DOWNBEAT')
    print('')
    print('  the annotated downbeat is at %.4f s, which is envelope'
          % truth)
    print('  index %.1f' % (truth * fps))
    print('')

    centre = int(round(truth * fps))
    for offset in range(-6, 7):
        index = centre + offset
        if 0 <= index < len(envelope):
            value = float(envelope[index])
            mark = ''
            if offset == 0:
                mark = '   <== THE ANNOTATED DOWNBEAT'
            print('    %+3d  %8.4f s  the envelope %8.4f%s'
                  % (offset, index / fps, value, mark))
    print('')

    # The strongest onset in the whole track, and how far it is from
    # the annotation.
    peak_index = int(np.argmax(envelope))
    print('  THE STRONGEST ONSET IN THE WHOLE TRACK')
    print('    at %.4f s, which is %+.4f s from the annotated downbeat'
          % (peak_index / fps, peak_index / fps - truth))
    print('')

    # The first few strong onsets, in order.
    threshold = float(np.max(envelope)) * 0.5
    strong = []
    for index in range(len(envelope)):
        if envelope[index] > threshold:
            if strong and index - strong[-1] < int(0.05 * fps):
                if envelope[index] > envelope[strong[-1]]:
                    strong[-1] = index
                continue
            strong.append(index)
    print('  THE FIRST 12 STRONG ONSETS (half the maximum)')
    print('    %s' % [round(i / fps, 4) for i in strong[:12]])
    print('')

    # THE AUDIO ITSELF, around the annotation.
    print('  THE AUDIO AROUND THE ANNOTATED DOWNBEAT')
    print('')
    window = int(0.5 * sr)
    start = max(0, int((truth - 0.25) * sr))
    end = min(mono.size, start + window)
    segment = mono[start:end]
    for line in plot(segment):
        print('    %s' % line)
    print('')
    marker = int((truth - (start / sr)) * sr / len(segment) * 74)
    print('    the annotated downbeat is at column %d of the plot above' % marker)
    print('    (the plot spans %.4f s to %.4f s)'
          % (start / sr, end / sr))
    print('')

    # THE ENERGY BEFORE AND AFTER, which is what a downbeat sounds
    # like.
    print('  THE ENERGY IN WINDOWS AROUND THE ANNOTATED DOWNBEAT')
    print('')
    for offset_ms in (-1000, -500, -250, -100, 0, 100, 250, 500, 1000):
        centre_s = truth + offset_ms / 1000.0
        lo = int(centre_s * sr)
        hi = lo + int(0.05 * sr)
        if lo < 0 or hi > mono.size:
            continue
        block = mono[lo:hi]
        rms = float(np.sqrt(np.mean(block ** 2)))
        print('    %+6d ms  the RMS %10.6f' % (offset_ms, rms))
    print('')


if __name__ == '__main__':
    main()
