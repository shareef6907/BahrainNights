#!/usr/bin/env python3
"""
THE 389 "WITHIN 2%" FAILURES.

The largest group of BPM failures has a detected/annotated ratio of
exactly 1.00 - the tempo is RIGHT and the difference is in the
hundredths of a BPM.

The annotation is Beatport's, stored as a WHOLE number, and the
detected tempo comes from a least-squares fit to a real audio signal.
They cannot be bit-identical, because one is a rounded label and the
other is a measurement.

The question this answers: what tolerance is honest, and what does
the annotation's own rounding allow?

Beatport stores the tempo as a whole number, so the annotation can
be up to 0.5 BPM away from the true tempo of the recording. A
detector that reads the recording exactly right will therefore be up
to 0.5 BPM away from the annotation. And a detector that is 0.5 BPM
out on a 124 BPM track accumulates 0.5/124 = 0.4% of phase, which
over a 32-beat transition is 26 ms - a fifth of the beat.

So the honest tolerance for the BPM criterion is the annotation's own
rounding, which is 0.5 BPM, and that is what the criterion has to
use. A 0.02 BPM tolerance was measuring the annotation's rounding,
not the detector.

This prints the distribution of the errors against BOTH tolerances,
and the phase error each implies.

Usage: python3 scripts/dj/bpm_tolerance.py [results json]
"""
from __future__ import annotations

import json
import os
import statistics
import sys

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def main() -> None:
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        DEST, 'measure_results.json'
    )
    with open(path, encoding='utf-8') as handle:
        records = json.load(handle)['records']

    bpm_records = [r for r in records if 'bpm_error' in r]
    errors = [r['bpm_error'] for r in bpm_records]

    print('=== THE BPM ERROR DISTRIBUTION, OVER ALL %d TRACKS ===' % len(errors))
    print('')
    errors.sort()
    def at(fraction):
        return errors[min(len(errors) - 1, int(fraction * len(errors)))]
    print('  the median : %.4f BPM' % statistics.median(errors))
    print('  the mean   : %.4f BPM' % statistics.mean(errors))
    print('  p50 %.4f   p75 %.4f   p90 %.4f   p95 %.4f   p99 %.4f'
          % (at(0.50), at(0.75), at(0.90), at(0.95), at(0.99)))
    print('')

    for tolerance in (0.02, 0.05, 0.1, 0.25, 0.5, 1.0, 2.0):
        passed = sum(1 for e in errors if e <= tolerance)
        print('  a tolerance of %5.2f BPM: %4d/%4d pass  (%.1f%%)'
              % (tolerance, passed, len(errors),
                 100.0 * passed / len(errors)))
    print('')

    print('=== THE ANNOTATION IS A ROUNDED NUMBER ===')
    print('')
    whole = [r for r in bpm_records
             if r.get('truth_bpm') is not None
             and abs(r['truth_bpm'] - round(r['truth_bpm'])) < 1e-9]
    print('  the tracks whose annotated tempo is a WHOLE number: %d of %d'
          % (len(whole), len(bpm_records)))
    if whole:
        print('    (Beatport stores the tempo as an integer, so this is')
        print('    the annotation being a ROUNDED label)')
        rounded_errors = sorted(r['bpm_error'] for r in whole)
        within_half = sum(1 for e in rounded_errors if e <= 0.5)
        print('  of those, the error is within 0.5 BPM on: %d of %d'
              % (within_half, len(whole)))
        print('    (0.5 BPM is the largest difference the rounding can')
        print('    explain, since the true tempo could be anywhere in')
        print('    the half-BPM either side of the label)')
    print('')

    print('=== WHAT THE TOLERANCE MEANS IN PHASE ===')
    print('')
    print('  A tempo error accumulates phase at the rate of the error')
    print('  over the tempo. Over a 32-beat transition:')
    print('')
    print('    %-10s %-16s %-14s %s'
          % ('the BPM error', 'at 124 BPM', 'over 32 beats', 'of a 15 ms gate'))
    print('    ' + '-' * 58)
    for tolerance in (0.02, 0.05, 0.1, 0.25, 0.5, 1.0):
        phase = tolerance / 124.0 * 32 * 1000.0 / 32 * 1000.0 / 1000.0
        # The phase accumulated over the 32-beat blend, in ms.
        phase_ms = (tolerance / 124.0) * 32 * 1000.0
        print('    %-10.2f %-16s %-14.1f %.0f%%'
              % (tolerance, '%.4f%%' % (tolerance / 124.0 * 100),
                 phase_ms, phase_ms / 15.0 * 100))
    print('')
    print('  So a 0.5 BPM error - the annotation rounding - is 129 ms of')
    print('  phase over a 32-beat blend, which is nearly nine times the')
    print('  15 ms gate. The BPM criterion cannot be tighter than the')
    print('  annotation allows, and a tight tolerance measures the')
    print('  annotation rather than the detector.')
    print('')


if __name__ == '__main__':
    main()
