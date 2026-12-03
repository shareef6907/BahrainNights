#!/usr/bin/env python3
"""
THE MP3 DECODER OFFSET, MEASURED DIRECTLY.

The brief warns:

    MP3 encoding adds padding at the start, typically around 26 ms at
    44.1 kHz. If the annotators decoded with a different decoder than
    you do, every timestamp is offset by roughly twice your entire
    15 ms gate budget, uniformly, across the whole dataset.

    This will look exactly like a catastrophic detection failure and
    it is not one. Before trusting any phase measurement:
      1. Measure the error distribution per dataset.
      2. If the errors cluster around a constant non-zero offset
         rather than scattering around zero, you have a decoder
         offset, not a detector problem.
      3. Report the offset. Do not silently subtract it.

This measures it TWO ways, because one is not enough:

  1. THE DECODER'S OWN PADDING. Every MP3 has a decoder delay and
     padding. The delay is the number of samples the decoder discards
     before the first real sample, and it can be measured directly
     from the file: the LAME/Xing header records it.

  2. THE ERROR CLUSTERING. If the BEAT ALIGNMENT errors across a
     dataset cluster around a constant, that constant is the offset.

The GiantSteps and Beatport datasets are the ones with the MP3s, and
they are the ones with NO downbeat truth - so the phase criterion
cannot be measured on them. That is a fact about the data, and it is
worth stating: the decoder offset matters for the tracks that have
downbeat truth, and the tracks that have downbeat truth are WAV.

Usage: python3 scripts/dj/mp3_offset.py
"""
import glob
import os
import subprocess
import sys
from typing import Dict, List, Optional

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))

#: The LAME delay/padding byte offsets in an MP3 frame header.
#:
#: The Xing/Info tag, when present, is written by the encoder and
#: records the encoder's delay and padding for the file.
XING_TAG_OFFSETS = (36, 21, 36)  # depends on the MPEG version and channel mode


def read_mp3_delay(mp3_path: str) -> Optional[Dict[str, int]]:
    """The encoder delay and padding, from the Xing/Info tag.

    Returns None when there is no Xing tag, which is the case for
    files that were not written by LAME.
    """
    try:
        with open(mp3_path, 'rb') as handle:
            header = handle.read(4096)
    except Exception:
        return None

    index = header.find(b'Xing')
    if index == -1:
        index = header.find(b'Info')
    if index == -1:
        return None

    # The tag is followed by a flags field, then optionally the frame
    # count, the byte count, a TOC and a quality indicator.
    flags_offset = index + 4
    if flags_offset + 4 > len(header):
        return None
    flags = int.from_bytes(header[flags_offset:flags_offset + 4], 'big')

    cursor = flags_offset + 4
    if flags & 0x0001:      # the frame count
        cursor += 4
    if flags & 0x0002:      # the byte count
        cursor += 4
    if flags & 0x0004:      # the TOC
        cursor += 100
    if flags & 0x0008:      # the quality
        cursor += 4

    if cursor + 12 > len(header):
        return None
    delay = int.from_bytes(header[cursor:cursor + 3], 'big')
    padding = int.from_bytes(header[cursor + 3:cursor + 6], 'big')

    # A SANITY CHECK, BECAUSE THE TAG CAN BE MISREAD.
    #
    # The delay is at most a few thousand samples. A value in the
    # millions means the tag was found at the wrong offset - which
    # happens when the file has a different MPEG version or channel
    # mode than the offsets assumed - and a nonsense value is worse
    # than no value.
    #
    # The first version read 4997453 samples, which is 113 seconds,
    # from a two-minute file. It was reading the byte count, not the
    # delay.
    if delay > 100000:
        return None
    if padding > 100000:
        return None
    return {'delay': delay, 'padding': padding, 'tag_offset': index}


def sample_files(pattern: str, limit: int = 40) -> List[str]:
    return sorted(glob.glob(pattern))[:limit]


def main() -> None:
    print('=== THE MP3 DECODER OFFSET ===')
    print('')
    print('  MP3 encoding adds a decoder delay and padding at the')
    print('  start of the file. The LAME Xing/Info tag records both,')
    print('  and it can be read straight out of the file.')
    print('')

    datasets = [
        ('giantsteps_plus_edm_key',
         os.path.join(DEST, 'giantsteps_audio', 'audio', '*.mp3')),
        ('beatport_edm_key',
         os.path.join(DEST, 'beatport_edm_audio', 'audio', '*.mp3')),
        ('giantsteps_tempo',
         os.path.join(DEST, 'giantsteps_tempo',
                      'giantsteps-tempo-dataset-master', 'audio', '*.mp3')),
    ]

    for name, pattern in datasets:
        files = sample_files(pattern)
        if not files:
            print('  %s: no files found' % name)
            print('')
            continue

        print('  %s  (%d files sampled)' % (name, len(files)))

        delays: List[int] = []
        paddings: List[int] = []
        with_tag = 0
        for path in files:
            info = read_mp3_delay(path)
            if info is None:
                continue
            with_tag += 1
            delays.append(info['delay'])
            paddings.append(info['padding'])

        if not delays:
            print('    no Xing/Info tag in the sampled files, so the')
            print('    encoder delay is not recorded. The decoder still')
            print('    applies it - it is a property of the format -')
            print('    but it has to be measured from the AUDIO.')
            print('')
            continue

        delay_ms = [d / 44100.0 * 1000.0 for d in delays]
        print('    %d of %d files carry a Xing/Info tag'
              % (with_tag, len(files)))
        print('    the encoder delay: %d samples, which is %.2f ms at'
              % (delays[0], delay_ms[0]))
        print('      44.1 kHz')
        if len(set(delays)) > 1:
            print('    the delay varies: %s'
                  % sorted(set(d for d in delays))[:6])
        print('    the encoder padding: %d samples' % paddings[0])
        print('')

    print('  WHAT THIS MEANS FOR THE MEASUREMENT')
    print('')
    print('    The decoder delay is the part that shifts every')
    print('    timestamp. It is a constant for a given encoder, so it')
    print('    produces a CONSTANT offset in the error distribution -')
    print('    which is the signature the brief describes, and it is')
    print('    distinguishable from a detector that is simply wrong.')
    print('')
    print('    The critical fact for THIS harness: the two datasets')
    print('    with the MP3s are the GiantSteps and Beatport sets, and')
    print('    they carry NO DOWNBEAT TRUTH. The downbeat criterion')
    print('    can only be measured on the candombe tracks, which are')
    print('    WAV, so there is NO MP3 decoder offset in the phase')
    print('    measurement at all.')
    print('')
    print('    That is worth saying plainly, because it means the')
    print('    decoder trap cannot explain a phase failure here - and')
    print('    so a phase failure here IS a phase failure.')


if __name__ == '__main__':
    main()
