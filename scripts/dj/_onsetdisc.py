#!/usr/bin/env python3
"""
WHERE ARE THE ONSETS IN THE CANDOMBE TRACK?

The level-based music-start detector returns 0.76 s, but the music
starts at 3.41 s. The 0.76 s bump is a room-noise event, not the
music.

The spurious beats are at 0.92, 1.52, 2.14, 2.78 s - and they are
REGULAR at the beat period, so the tracker found a periodic pattern in
the room noise. That means a regularity test cannot separate them
either.

What CAN separate them is the ONSET: the music has transients, and
the room noise does not. So the discriminator has to be whether each
beat sits on a spectral-flux peak.

This prints the onset peaks near each of the first beats, so the
discriminator is designed against the real data rather than a guess.

Run: python3 scripts/dj/_onsetdisc.py
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from engine import analysis  # noqa: E402
from engine.refine import onset_strength_envelope  # noqa: E402
from engine.table import read_table  # noqa: E402

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def main() -> None:
    tracks = read_table(os.path.join(DEST, 'track_table.json'))
    track = [t for t in tracks if 'Take_211' in t.track_id][0]

    mono = analysis.decode_to_mono(track.path)
    beats, _ = analysis.track_beats_and_downbeats(mono)
    envelope = onset_strength_envelope(mono)
    fps = analysis.ANALYSIS_SAMPLE_RATE / 512.0

    print('=== THE FIRST DETECTED BEATS, AND THE ONSET UNDER EACH ===')
    print('')
    print('  %-4s %10s %10s %10s %10s  %s'
          % ('beat', 'time', 'env at', 'env max', 'the ratio', 'a real onset?'))
    print('  ' + '-' * 72)

    for index, beat in enumerate(beats[:14]):
        centre = int(round(float(beat) * fps))
        # The envelope in a 40 ms window around the beat.
        half = int(0.040 * fps)
        lo = max(0, centre - half)
        hi = min(len(envelope), centre + half + 1)
        segment = envelope[lo:hi]
        if segment.size == 0:
            continue
        value_at = float(envelope[centre]) if centre < len(envelope) else 0.0
        peak = float(np.max(segment))
        ratio = value_at / peak if peak > 0 else 0.0

        # Is this beat ON a peak? The peak must be local and within a
        # few ms.
        peak_index = int(np.argmax(segment)) + lo
        local_max = (
            0 < peak_index < len(envelope) - 1
            and envelope[peak_index] >= envelope[peak_index - 1]
            and envelope[peak_index] >= envelope[peak_index + 1]
        )
        offset_ms = (peak_index - centre) / fps * 1000.0

        print('  %-4d %10.4f %10.4f %10.4f %10.2f  %s (%.1f ms from the beat)'
              % (index, float(beat), value_at, peak, ratio,
                 'YES' if (local_max and abs(offset_ms) < 15) else 'no',
                 offset_ms))

    print('')
    print('=== THE ONSET ENVELOPE AROUND EACH, IN DETAIL ===')
    print('')
    for index, beat in enumerate(beats[:8]):
        centre = int(round(float(beat) * fps))
        half = int(0.030 * fps)
        lo = max(0, centre - half)
        hi = min(len(envelope), centre + half + 1)
        values = envelope[lo:hi]
        print('  beat %d at %.4f s:' % (index, float(beat)))
        print('    %s' % [round(float(v), 2) for v in values])
    print('')


if __name__ == '__main__':
    main()
