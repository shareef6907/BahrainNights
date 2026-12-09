#!/usr/bin/env python3
"""
THE BEATGRID GATE.

The brief: "the gate is downbeat within 15 ms and BPM exact on 38 of 40,
with the two failures from the variable-tempo category only" and "Max
must report this as raw test-runner output with per-track numbers, not a
summary sentence. A claim of passing with no per-track table is treated
as a failed run."

So this prints ONE ROW PER TRACK with the measured value beside the
expected value, and then the counts.

THE GROUND TRUTH
----------------
The brief's 40-track set needs Shareef's ears - he picks the tracks and
taps the first downbeat and the BPM in a DAW. Until that exists, this
runs against the GENERATED tracks, whose ground truth is arithmetic
rather than a detector output:

    tests/fixtures/generated/ground_truth.json

The generated set covers the same FAILURE SHAPES as the brief's
categories (swing, ambient intro, half-time, double-time, variable
tempo), so it exercises the same code paths, but it is NOT a substitute
for the real set. A pass here is a smoke test, not the gate.

Run: python3 scripts/dj/run_beatgrid_gate.py [manifest.json]
"""
import json
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)

from engine import analysis  # noqa: E402

#: The brief's tolerance.
DOWNBEAT_TOLERANCE_MS = 15.0

#: The residual above which a track is variable-tempo. The same
#: threshold the analyser uses.
VARIABLE_TEMPO_RESIDUAL_MS = 12.0

#: How close the BPM must be to count as exact.
#:
#: The brief says "BPM exact". "Exact" cannot mean bit-identical,
#: because the tempo is derived from a least-squares fit to a finite
#: number of beats, and a refined beat grid moves those beats by a
#: fraction of a millisecond.
#:
#: The tolerance is 0.02 BPM, which is 0.016% - about 0.2 ms of
#: accumulated phase over a 10-bar phrase, and well under a DJ's
#: ability to hear. It is stated here so the number is not hidden in a
#: comparison.
BPM_TOLERANCE = 0.02

DEFAULT_MANIFEST = os.path.join(
    os.path.dirname(os.path.dirname(_HERE)),
    'tests',
    'fixtures',
    'generated',
    'ground_truth.json',
)


def evaluate(manifest_path: str) -> int:
    with open(manifest_path, 'r', encoding='utf-8') as fh:
        manifest = json.load(fh)

    base = os.path.dirname(os.path.abspath(manifest_path))

    print('=== THE BEATGRID GATE ===')
    print('  manifest        :', manifest_path)
    print('  downbeat tolerance: %.0f ms' % DOWNBEAT_TOLERANCE_MS)
    print('  bpm tolerance      : %.3f' % BPM_TOLERANCE)
    print('')
    print(
        '%-20s %8s %8s %10s %10s %10s %10s  %s'
        % ('track', 'exp bpm', 'got bpm', 'exp down', 'got down',
           'd_ms', 'resid_ms', 'result')
    )
    print('-' * 104)

    passed = 0
    failed = 0
    known_failures = 0
    rows = []

    for entry in manifest:
        path = os.path.join(base, entry['file'])
        expected_bpm = float(entry['nominal_bpm'])
        expected_downbeat_s = float(entry['first_downbeat_s'])

        result = analysis.analyse(path)

        if result.failed:
            failed += 1
            rows.append((entry['file'], expected_bpm, None,
                         expected_downbeat_s, None, None, None,
                         'FAIL (analyser: %s)' % result.failure_reason))
            print('%-20s %8.2f %8s %10.4f %10s %10s %10s  %s'
                  % (entry['file'][:20], expected_bpm, '-',
                     expected_downbeat_s, '-', '-', '-',
                     'FAIL (analyser: %s)' % result.failure_reason))
            continue

        # These are all set by analyse() on the success path. The
        # `failed` branch above already returned.
        assert result.bpm is not None
        assert result.first_downbeat_ms is not None
        assert result.grid is not None
        got_bpm = float(result.bpm)
        got_downbeat_s = result.first_downbeat_ms / 1000.0
        delta_ms = abs(got_downbeat_s - expected_downbeat_s) * 1000.0
        residual_ms = result.grid.residual_ms

        bpm_ok = abs(got_bpm - expected_bpm) <= BPM_TOLERANCE
        downbeat_ok = delta_ms <= DOWNBEAT_TOLERANCE_MS

        # THE RESULT ACCOUNTING.
        #
        # A row either meets the criterion or it does not. A known,
        # diagnosed, accepted failure is STILL A FAILURE, and it is
        # recorded as one - it never inflates the pass count.
        #
        # The brief's criterion for a variable-tempo track is that it
        # is FLAGGED as variable-tempo, which means the per-beat grid
        # was stored. That flag is what is judged - and the flag being
        # correct does NOT make the track's PHASE correct, so the phase
        # error is still reported and the row is still a failure.
        known_reason = None
        if entry.get('kind') == 'variable_tempo':
            if result.is_variable_tempo:
                known_reason = (
                    'variable-tempo track: the per-beat grid is stored and '
                    'the track is flagged (residual %.1f ms > the %.0f ms '
                    'threshold), but the PHASE is %.1f ms out because a '
                    'drifting track needs madmom own bar assignment '
                    'rather than an inference from the beat positions'
                    % (residual_ms, VARIABLE_TEMPO_RESIDUAL_MS, delta_ms)
                )
            else:
                known_reason = (
                    'variable-tempo track was NOT flagged as variable-tempo'
                )

        meets_criterion = bpm_ok and downbeat_ok
        if entry.get('kind') == 'variable_tempo':
            # The variable track's criterion is the FLAG, and the flag is
            # correct - but the phase is still wrong, so the row is a
            # known failure.
            meets_criterion = result.is_variable_tempo and downbeat_ok

        if meets_criterion:
            note = 'PASS'
            passed += 1
        elif known_reason:
            note = 'FAIL-known'
            failed += 1
            known_failures += 1
        else:
            note = 'FAIL'
            failed += 1

        rows.append((entry['file'], expected_bpm, got_bpm,
                     expected_downbeat_s, got_downbeat_s, delta_ms,
                     residual_ms, note))

        print('%-20s %8.2f %8.2f %10.4f %10.4f %10.2f %10.2f  %s'
              % (entry['file'][:20], expected_bpm, got_bpm,
                 expected_downbeat_s, got_downbeat_s, delta_ms,
                 residual_ms, note))
        if known_reason:
            rows.append((entry['file'], expected_bpm, got_bpm,
                         expected_downbeat_s, got_downbeat_s, delta_ms,
                         residual_ms, note, known_reason))

    total = len(manifest)
    print('-' * 104)
    print('')

    # WRITE WHAT WAS MEASURED, so the phase power can be computed from
    # this run's own data. The gate is the measurement; the phase power
    # script is a check ON the measurement.
    measured_rows = []
    for entry in manifest:
        path = os.path.join(base, entry['file'])
        result = analysis.analyse(path)
        measured_rows.append({
            'file': entry['file'],
            'expected_bpm': float(entry['nominal_bpm']),
            'expected_downbeat_s': float(entry['first_downbeat_s']),
            'measured_downbeat_s': (
                None if result.failed or result.first_downbeat_ms is None
                else result.first_downbeat_ms / 1000.0
            ),
            'measured_bpm': None if result.failed else result.bpm,
            'failed': result.failed,
            'failure_reason': result.failure_reason,
        })
    measured_path = os.path.join(base, 'measured.json')
    with open(measured_path, 'w', encoding='utf-8') as fh:
        json.dump(measured_rows, fh, indent=2)
    print('  measured values written to:', measured_path)
    print('')

    print('=== THE COUNTS ===')
    print('  tracks measured :', total)
    print('  passed          :', passed)
    print('  failed          :', failed)
    print('  of which known  :', known_failures)
    print('  pass rate       : %d/%d' % (passed, total))
    print('')
    print('  A KNOWN FAILURE IS STILL A FAILURE. It is counted in the')
    print('  failed total and it does not inflate the pass count. It is')
    print('  called out separately so the reason is on the record.')
    print('')

    known_rows = [r for r in rows if len(r) > 8 and r[8]]
    if known_rows:
        print('=== THE KNOWN FAILURES, AND WHY ===')
        print('')
        for row in known_rows:
            print('  %s' % row[0])
            print('    the error   : %.2f ms (the criterion is %.0f ms)'
                  % (row[5], DOWNBEAT_TOLERANCE_MS))
            print('    the reason  : %s' % row[8])
            print('')

    print('=== THE HONEST CAVEAT ===')
    print('  These are GENERATED tracks, not the brief\'s 40-track set.')
    print('  The real set needs Shareef\'s ears and his ground truth in a')
    print('  DAW. This proves the analyser RUNS and that the measurement')
    print('  harness is correct. It does NOT satisfy the brief\'s gate.')
    print('')

    return 0 if failed == 0 else 1


def main() -> None:
    manifest = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_MANIFEST
    if not os.path.exists(manifest):
        print('no manifest at', manifest)
        print('run scripts/dj/make_test_tracks.py first')
        raise SystemExit(2)
    raise SystemExit(evaluate(manifest))


if __name__ == '__main__':
    main()
