#!/usr/bin/env python3
"""
WHY DO 752 TRACKS FAIL THE BPM CRITERION?

The BPM error distribution is BIMODAL:

    p05 0.00   p25 0.00   p50 0.01   p75 0.37   p95 86.50

Most tracks are essentially exact. A few are catastrophically out.
That is the signature of an OCTAVE error, not of a detector that is
consistently wrong - and the brief's step 4 is exactly about that:

    "Electronic music is routinely detected at half or double tempo.
    Clamp the result into 85-155 BPM by halving or doubling, then
    sanity-check against the detected beat spacing."

So this checks: of the failures, how many are EXACTLY double or
exactly half the annotation, and how many are something else.

The something else is the real bug list.

Usage: python3 scripts/dj/explain_bpm_failures.py [results json]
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

    print('=== THE BPM FAILURES, EXAMINED ===')
    print('')
    print('  the tracks with a BPM truth : %d' % len(bpm_records))
    print('  the failures                 : %d' % len(failures))
    print('')

    buckets = collections.Counter()
    ratios = collections.Counter()
    examples = collections.defaultdict(list)

    for record in failures:
        truth = record.get('truth_bpm')
        detected = record.get('detected_bpm')
        error = record.get('bpm_error')
        if truth is None or detected is None or error is None:
            buckets['no tempo detected'] += 1
            examples['no tempo detected'].append(record)
            continue

        # The ratio, and whether it is exactly 2 or exactly 0.5.
        if truth > 0:
            ratio = detected / truth
        else:
            ratio = 0.0

        if abs(ratio - 2.0) < 0.02:
            key = 'EXACTLY DOUBLE the annotation'
        elif abs(ratio - 0.5) < 0.02:
            key = 'EXACTLY HALF the annotation'
        elif abs(ratio - 1.0) < 0.02:
            key = 'within 2% but outside the tolerance'
        elif truth < 85 or truth > 155:
            key = 'the annotation is OUTSIDE 85-155, so it cannot be '
            key += 'reached by halving or doubling'
        else:
            key = 'SOMETHING ELSE - a real disagreement'

        buckets[key] += 1
        ratios[round(ratio, 2)] += 1
        if len(examples[key]) < 5:
            examples[key].append(record)

    for key, count in buckets.most_common():
        print('  %4d  %s' % (count, key))
    print('')

    print('  THE MOST COMMON RATIOS')
    print('')
    for ratio, count in ratios.most_common(14):
        print('    detected/annotated = %6.2f   %4d tracks' % (ratio, count))
    print('')

    print('  THE EXAMPLES')
    print('')
    for key in buckets:
        if 'SOMETHING ELSE' not in key and 'OUTSIDE' not in key:
            continue
        print('  %s' % key)
        for record in examples[key][:5]:
            print('    %-42s the annotation %7.2f  we read %7.2f  (%.2f BPM)'
                  % (record['track_id'][:42],
                     record.get('truth_bpm') or 0,
                     record.get('detected_bpm') or 0,
                     record.get('bpm_error') or 0))
        print('')

    # The annotation's own plausibility.
    print('=== THE ANNOTATION TEMPOS OUTSIDE 85-155 ===')
    print('')
    outside = [r for r in bpm_records
                if r.get('truth_bpm') is not None
                and not (85.0 <= r['truth_bpm'] <= 155.0)]
    print('  the tracks whose ANNOTATED tempo is outside 85-155: %d of %d'
          % (len(outside), len(bpm_records)))
    values = sorted(r['truth_bpm'] for r in outside)
    if values:
        print('  their values: %s' % [round(v, 1) for v in values[:20]])
        print('    and the last: %s' % [round(v, 1) for v in values[-8:]])
    print('')
    print('  A tempo outside 85-155 is either a half-time or a')
    print('  double-time track, or an annotation error. The brief says')
    print('  to clamp into 85-155 BY HALVING OR DOUBLING, so those')
    print('  tracks are reachable - but only if the clamp knows which')
    print('  way to go, and the annotation tells us.')
    print('')

    # How many of the failures would the clamp have fixed?
    print('=== HOW MANY FAILURES WOULD THE CLAMP HAVE FIXED? ===')
    print('')
    fixed_by_clamp = 0
    for record in failures:
        truth = record.get('truth_bpm')
        detected = record.get('detected_bpm')
        if truth is None or detected is None:
            continue
        # The clamp: halve or double the detected tempo into 85-155.
        clamped = detected
        while clamped < 85.0 and clamped > 0:
            clamped *= 2.0
        while clamped > 155.0:
            clamped /= 2.0
        if abs(clamped - truth) <= 0.02:
            fixed_by_clamp += 1
    print('  the clamp alone would fix: %d of the %d failures'
          % (fixed_by_clamp, len(failures)))
    print('')


if __name__ == '__main__':
    main()
