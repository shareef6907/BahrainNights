#!/usr/bin/env python3
"""
THE ANNOTATION FIELDS, SAMPLED.

The metadata JSON has bpm, key, genres and a preview offset. This
samples real values so the normalisation can be written against them -
including the FORMAT of the bpm value, which may be a string, and the
range of tempos, which decides the octave handling.

Usage: python3 scripts/dj/sample_annotations.py [archive name]
"""
import collections
import json
import os
import sys
import zipfile

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def main() -> None:
    name = sys.argv[1] if len(sys.argv) > 1 else 'giantsteps_plus_metadata.zip'
    path = os.path.join(DEST, name)

    bpms = []
    keys = collections.Counter()
    genres = collections.Counter()
    types = collections.Counter()
    durations = []
    preview_starts = []
    missing_bpm = 0
    missing_key = 0
    total = 0

    with zipfile.ZipFile(path) as archive:
        entries = [
            e for e in archive.namelist()
            if e.endswith('.json') and not e.startswith('__MACOSX')
        ]
        for entry in entries:
            with archive.open(entry) as handle:
                try:
                    data = json.loads(handle.read().decode('utf-8', 'replace'))
                except Exception:
                    continue
            total += 1

            bpm = data.get('bpm')
            if bpm is None or bpm == '':
                missing_bpm += 1
            else:
                try:
                    bpms.append(float(bpm))
                except (TypeError, ValueError):
                    pass

            key = data.get('key')
            if not key:
                missing_key += 1
            else:
                keys[str(key)] += 1

            for genre in data.get('genres', []) or []:
                genres[genre.get('name')] += 1

            types[data.get('type')] += 1

            duration = (data.get('duration') or {}).get('milliseconds')
            if duration:
                durations.append(int(duration))

            offset = ((data.get('preview') or {}).get('mp3') or {}).get('offset') or {}
            if offset.get('start') is not None:
                preview_starts.append(int(offset['start']))

    print('=== %s ===' % name)
    print('  files: %d' % total)
    print('  missing bpm: %d   missing key: %d' % (missing_bpm, missing_key))
    print('')

    if bpms:
        bpms.sort()
        print('  THE BPM VALUES')
        print('    the type of the first value: %s'
              % type(bpms[0]).__name__)
        print('    min %.2f   max %.2f' % (bpms[0], bpms[-1]))
        print('    the first 12: %s' % [round(b, 2) for b in bpms[:12]])
        print('    the last 12 : %s' % [round(b, 2) for b in bpms[-12:]])
        in_range = sum(1 for b in bpms if 85.0 <= b <= 155.0)
        print('    inside 85-155: %d of %d (%.1f%%)'
              % (in_range, len(bpms), 100.0 * in_range / len(bpms)))
        # The distribution, in the octave buckets that matter.
        buckets = collections.Counter()
        for b in bpms:
            if b < 85:
                buckets['below 85'] += 1
            elif b <= 155:
                buckets['85-155'] += 1
            else:
                buckets['above 155'] += 1
        print('    the buckets: %s' % dict(buckets))
        print('')

    print('  THE KEYS (%d distinct)' % len(keys))
    for key, count in keys.most_common(30):
        print('    %-24s %d' % (key, count))
    print('')

    print('  THE GENRES (%d distinct)' % len(genres))
    for genre, count in genres.most_common(40):
        print('    %-30s %d' % (genre, count))
    print('')

    print('  THE TYPES: %s' % dict(types))
    if durations:
        durations.sort()
        print('  the FULL TRACK duration, min %d ms  max %d ms'
              % (durations[0], durations[-1]))
    if preview_starts:
        preview_starts.sort()
        print('  the PREVIEW START offset in the full track:')
        print('    min %d ms  max %d ms  median %d ms'
              % (preview_starts[0], preview_starts[-1],
                 preview_starts[len(preview_starts) // 2]))
    print('')


if __name__ == '__main__':
    main()
