#!/usr/bin/env python3
"""
WHAT IS IN THE "BEAT THIS!" ANNOTATIONS.

Zenodo 13922116 has the beat AND downbeat annotations for 16
datasets. This counts them, per dataset, so the gate's denominator
can be seen BEFORE any audio is downloaded.

The critical question: which datasets have DOWNBEAT annotations, and
how many tracks is that in total?

The answer decides which audio to download. The audio ranges from
307 MB (gtzan) to 33 GB (asap), so downloading the wrong ones wastes
hours.

Usage: python3 scripts/dj/count_beat_this.py
"""
from __future__ import annotations

import collections
import json
import os
import sys

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))
ROOT = os.path.join(DEST, 'beat_this_annotations', 'beat_this_annotations-1.0')


def main() -> None:
    if not os.path.isdir(ROOT):
        print('the annotations are not at %s' % ROOT)
        raise SystemExit(1)

    print('=== THE DATASETS IN THE BEAT THIS! COLLECTION ===')
    print('')
    print('  %-16s %8s %10s %10s' % ('the dataset', 'the tracks', 'the beats', 'the downbeats'))
    print('  ' + '-' * 50)

    totals = collections.Counter()
    per_dataset = {}

    for dataset in sorted(os.listdir(ROOT)):
        dataset_dir = os.path.join(ROOT, dataset)
        if not os.path.isdir(dataset_dir):
            continue

        annotations_dir = os.path.join(dataset_dir, 'annotations')
        if not os.path.isdir(annotations_dir):
            continue

        beats_dir = os.path.join(annotations_dir, 'beats')
        downbeats_dir = os.path.join(annotations_dir, 'downbeats')

        beat_files = []
        downbeat_files = []
        if os.path.isdir(beats_dir):
            beat_files = [f for f in os.listdir(beats_dir) if f.endswith('.beats')]
        if os.path.isdir(downbeats_dir):
            downbeat_files = [
                f for f in os.listdir(downbeats_dir) if f.endswith('.downbeats')
            ]

        # THE DOWNBEATS ARE IN THE BEATS FILE, AS THE SECOND COLUMN.
        #
        # The format is `time_seconds<TAB>beat_position_in_bar`, so a
        # beat with position 1 IS a downbeat. And info.json says
        # whether the dataset has them:
        #
        #     {"has_downbeats": true}
        #
        # So the downbeats are derived from the beat position, not
        # read from a separate directory.
        info_path = os.path.join(dataset_dir, 'info.json')
        has_downbeats = False
        if os.path.exists(info_path):
            try:
                with open(info_path, encoding='utf-8') as fh:
                    has_downbeats = bool(
                        json.load(fh).get('has_downbeats', False)
                    )
            except Exception:
                has_downbeats = False
        if has_downbeats:
            downbeat_files = list(beat_files)

        # The number of BEATS and DOWNBEATS in the annotation files.
        beat_count = 0
        downbeat_count = 0
        for name in beat_files:
            try:
                with open(os.path.join(beats_dir, name), encoding='utf-8') as fh:
                    beat_count += sum(1 for line in fh if line.strip())
            except Exception:
                pass
        if has_downbeats:
            for name in beat_files:
                try:
                    with open(os.path.join(beats_dir, name),
                              encoding='utf-8') as fh:
                        for line in fh:
                            parts = line.strip().split()
                            if len(parts) >= 2 and parts[1] == '1':
                                downbeat_count += 1
                except Exception:
                    pass

        per_dataset[dataset] = {
            'beat_files': len(beat_files),
            'downbeat_files': len(downbeat_files),
            'beats': beat_count,
            'downbeats': downbeat_count,
        }
        totals['datasets'] += 1
        totals['beat_files'] += len(beat_files)
        totals['downbeat_files'] += len(downbeat_files)
        totals['beats'] += beat_count
        totals['downbeats'] += downbeat_count

        print('  %-16s %8d %10d %10d'
              % (dataset, len(beat_files), beat_count, downbeat_count))

    print('')
    print('  THE TOTALS')
    print('    the datasets              : %d' % totals['datasets'])
    print('    the tracks with beats     : %d' % totals['beat_files'])
    print('    the tracks with DOWNBEATS : %d' % totals['downbeat_files'])
    print('    the beat annotations      : %d' % totals['beats'])
    print('    the downbeat annotations  : %d' % totals['downbeats'])
    print('')

    # The datasets that carry downbeat truth, biggest first.
    print('=== THE DATASETS WITH DOWNBEAT TRUTH ===')
    print('')
    with_downbeats = [
        (name, info['downbeat_files'])
        for name, info in per_dataset.items()
        if info['downbeat_files'] > 0
    ]
    with_downbeats.sort(key=lambda kv: -kv[1])
    for name, count in with_downbeats:
        print('  %-16s %4d tracks with downbeats' % (name, count))
    print('')

    # The format of one downbeat file, so it can be parsed.
    print('=== THE ANNOTATION FORMAT ===')
    print('')
    for dataset_name, _count in with_downbeats:
        name = dataset_name
        beats_dir = os.path.join(ROOT, name, 'annotations', 'beats')
        if not os.path.isdir(beats_dir):
            continue
        files = sorted(os.listdir(beats_dir))
        if not files:
            continue
        example = files[0]
        path = os.path.join(beats_dir, example)
        with open(path, encoding='utf-8') as fh:
            lines = [line for line in fh.read().splitlines() if line.strip()]
        print('  %s / %s' % (dataset, example))
        print('    the first 5 lines: %s' % lines[:5])
        print('    the last 3 lines : %s' % lines[-3:])
        print('    the lines        : %d' % len(lines))
        print('')
        break


if __name__ == '__main__':
    main()
