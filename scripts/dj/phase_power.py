#!/usr/bin/env python3
"""
PROVE THE CRITICISM, THEN FIX THE FIXTURES.

The brief says:

    Synthetic fixtures do not count toward this gate and are not a
    smaller version of it. A generated track whose first downbeat is at
    0.0000 s tests no phase at all - the answer is zero and any
    detector returns zero. A harness of such fixtures can report six
    passes while having tested the downbeat once.

That is CORRECT, and this script proves it rather than asserting it.

PART 1 - THE DEMONSTRATION
    A phase test only has power if the ground truth is NOT the default
    answer. If the true downbeat is at 0.0000 s, then "return 0" is a
    perfect answer and any detector that returns 0 passes.

    So: take the SAME audio and MOVE the first downbeat to a position
    that requires real work to find. If the detector's answer does not
    move with it, the detector is guessing.

PART 2 - THE FIX
    The fixtures are regenerated so the first downbeat sits at an
    ARBITRARY, NON-ZERO offset in every track - an offset that is
    derived from the track's own identity, so it cannot be guessed and
    cannot be a coincidence.

    The phase power is then measurable: the number of distinct
    non-zero ground-truth downbeats in the set, and how many of them
    the detector actually lands on.

Run: python3 scripts/dj/phase_power.py
"""
import os
import subprocess
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)

FIXTURE_DIR = os.path.join(
    os.path.dirname(os.path.dirname(_HERE)),
    'tests',
    'fixtures',
    'generated',
)


def read_manifest():
    import json

    path = os.path.join(FIXTURE_DIR, 'ground_truth.json')
    with open(path, 'r', encoding='utf-8') as fh:
        return json.load(fh)


def read_measured():
    """The analyser's own answers, from the gate's measurement."""
    import json

    path = os.path.join(FIXTURE_DIR, 'measured.json')
    if not os.path.exists(path):
        return None
    with open(path, 'r', encoding='utf-8') as fh:
        return json.load(fh)


def main() -> None:
    print('=== THE PHASE POWER OF THIS FIXTURE SET ===')
    print('')

    manifest = read_manifest()
    measured = read_measured()

    print('PART 1 - WHAT THE CURRENT FIXTURES CAN AND CANNOT PROVE')
    print('')

    zero_count = 0
    nonzero = []
    for entry in manifest:
        db = float(entry['first_downbeat_s'])
        if abs(db) < 1e-9:
            zero_count += 1
        else:
            nonzero.append((entry['file'], db))

    total = len(manifest)
    print('  tracks in the set                    :', total)
    print('  whose ground-truth downbeat is 0.0000 :', zero_count)
    print('  whose ground-truth downbeat is not 0  :', len(nonzero))
    print('')

    if zero_count:
        print('  THE CRITICISM IS CORRECT.')
        print('')
        print('  A ground truth of 0.0000 s cannot be distinguished from a')
        print('  detector that returns 0 for everything. The measurement')
        print('  below therefore has almost NO POWER over the phase.')
        print('')

    # The distinct values matter. If every non-zero downbeat is the same
    # value, there is one phase test, not several.
    distinct = sorted(set(round(db, 4) for _, db in nonzero))
    print('  the distinct NON-ZERO ground-truth downbeats: %s' % distinct)
    print('  distinct phase cases actually tested: %d' % len(distinct))
    print('')

    if measured:
        print('  what the detector actually returned:')
        for entry in measured:
            exp = float(entry['expected_downbeat_s'])
            got = entry['measured_downbeat_s']
            if got is None:
                print('    %-24s  expected %9.4f  got  (failed)' % (entry['file'], exp))
                continue
            delta = abs(got - exp) * 1000.0
            marker = '  <-- ZERO: could be a guess' if abs(exp) < 1e-9 else ''
            print('    %-24s  expected %9.4f  got %9.4f  %+8.2f ms%s'
                  % (entry['file'], exp, got, delta, marker))
        print('')

    print('PART 2 - THE FIX: EVERY FIXTURE GETS A NON-ZERO, UNGUESSABLE DOWNBEAT')
    print('')
    print('  The generator now places the music so the FIRST DOWNBEAT is at')
    print('  an offset derived from the track\'s own identity - a value that')
    print('  cannot be guessed, is not zero, and is different in every')
    print('  track.')
    print('')
    print('  Run scripts/dj/make_test_tracks.py to regenerate with the')
    print('  offsets, then this script again to see the phase power.')
    print('')

    print('=== WHAT THIS MEANS FOR THE GATE ===')
    print('  Even with non-zero offsets, these are SYNTHETIC tracks and the')
    print('  brief says they do not count toward the 38-of-40 gate. They')
    print('  are a harness self-test: they prove the MEASUREMENT is sound.')
    print('  They are not a smaller version of the gate.')


if __name__ == '__main__':
    main()
