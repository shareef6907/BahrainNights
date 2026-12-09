#!/usr/bin/env python3
"""
THE OCTAVE FAILURES, IN DETAIL.

161 tracks came out at exactly HALF the annotation and 25 at exactly
DOUBLE. The clamp works - it puts the tempo into 85-155 - so these
are cases where the detector read a tempo INSIDE 85-155 that is the
wrong octave.

That is not a bug in the clamp. It is the half-time / double-time
case the brief names:

    "Electronic music is routinely detected at half or double tempo.
    Clamp the result into 85-155 BPM by halving or doubling, then
    sanity-check against the detected beat spacing."

The clamp can only move a tempo that is OUTSIDE the range. A track
annotated at 128 BPM that is genuinely felt at 64 BPM - a half-time
section - is inside the range at 64? No: 64 is below 85, so it
would be doubled to 128.

So the question is: what are the actual detected and annotated
tempos on these tracks? This prints them.

There are two possibilities and they need different fixes:

  - the annotation is in a DIFFERENT CONVENTION (the dataset
    annotates the half-time value, or the double-time value), which
    the brief warns about: "Tempo annotation conventions differ
    between datasets on half and double time. Handle it explicitly
    and say how."

  - the detector is wrong.

The distinction is visible: if the annotation is 128 and we read 64,
the annotation is the double-time value. If the annotation is 64 and
we read 128, the annotation is the half-time value.

Usage: python3 scripts/dj/octave_failures.py [results json]
"""
from __future__ import annotations

import collections
import json
import os
import sys

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def main() -> None:
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        DEST, 'measure_results.json'
    )
    with open(path, encoding='utf-8') as handle:
        records = json.load(handle)['records']

    bpm_records = [r for r in records if 'bpm_error' in r]
    failures = [r for r in bpm_records if r.get('bpm_status') == 'FAIL']

    half = []
    double = []
    for record in failures:
        truth = record.get('truth_bpm')
        detected = record.get('detected_bpm')
        if not truth or not detected:
            continue
        if abs(detected / truth - 0.5) < 0.02:
            half.append(record)
        elif abs(detected / truth - 2.0) < 0.02:
            double.append(record)

    print('=== THE OCTAVE FAILURES ===')
    print('')
    print('  the detector read HALF the annotation : %d' % len(half))
    print('  the detector read DOUBLE the annotation: %d' % len(double))
    print('')

    print('=== THE DETECTED-HALF CASES ===')
    print('')
    print('  the annotation is the DOUBLE-TIME value and we read the')
    print('  half-time value.')
    print('')
    annotations = collections.Counter()
    detected_values = collections.Counter()
    for record in half:
        annotations[record['truth_bpm']] += 1
        detected_values[round(record['detected_bpm'], 1)] += 1
    print('  the ANNOTATED tempos: %s'
          % sorted(annotations.items(), key=lambda kv: -kv[1])[:12])
    print('  the DETECTED tempos  : %s'
          % sorted(detected_values.items(), key=lambda kv: -kv[1])[:12])
    print('')
    inside = sum(1 for r in half if 85.0 <= r['detected_bpm'] <= 155.0)
    print('  of these, the DETECTED tempo was inside 85-155: %d of %d'
          % (inside, len(half)))
    print('    (so the clamp could not have moved it - it was already')
    print('    in range, at the wrong octave)')
    print('')

    print('=== THE DETECTED-DOUBLE CASES ===')
    print('')
    annotations = collections.Counter()
    detected_values = collections.Counter()
    for record in double:
        annotations[record['truth_bpm']] += 1
        detected_values[round(record['detected_bpm'], 1)] += 1
    print('  the ANNOTATED tempos: %s'
          % sorted(annotations.items(), key=lambda kv: -kv[1])[:12])
    print('  the DETECTED tempos  : %s'
          % sorted(detected_values.items(), key=lambda kv: -kv[1])[:12])
    print('')

    # BY DATASET, because the conventions differ per dataset.
    print('=== BY DATASET ===')
    print('')
    per_dataset = collections.Counter()
    total_dataset = collections.Counter()
    for record in bpm_records:
        total_dataset[record['source_dataset']] += 1
        if record.get('bpm_status') == 'FAIL':
            per_dataset[record['source_dataset']] += 1
    for dataset in sorted(total_dataset):
        total = total_dataset[dataset]
        failed = per_dataset[dataset]
        print('  %-28s %4d/%-4d failed  (%.1f%%)'
              % (dataset, failed, total, 100.0 * failed / total))
    print('')

    # The annotations outside 85-155, per dataset.
    print('=== THE ANNOTATIONS OUTSIDE 85-155, PER DATASET ===')
    print('')
    outside = collections.Counter()
    for record in bpm_records:
        truth = record.get('truth_bpm')
        if truth is not None and not (85.0 <= truth <= 155.0):
            outside[record['source_dataset']] += 1
    for dataset in sorted(total_dataset):
        count = outside.get(dataset, 0)
        print('  %-28s %4d of %4d  (%.1f%%)'
              % (dataset, count, total_dataset[dataset],
                 100.0 * count / total_dataset[dataset]))
    print('')
    print('  A tempo outside 85-155 is a half-time or double-time')
    print('  track, or an annotation error. The brief warns that the')
    print('  convention differs BETWEEN DATASETS, so these are counted')
    print('  per dataset rather than pooled.')
    print('')


if __name__ == '__main__':
    main()
