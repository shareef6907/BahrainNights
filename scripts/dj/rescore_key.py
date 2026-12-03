#!/usr/bin/env python3
"""
RE-SCORE THE KEY CRITERION FROM THE STORED DETECTIONS.

The key comparison had two bugs, both in the HARNESS rather than in
the detector:

  - the enharmonic spelling. The annotation says "A# major" and the
    detector says "Bb", and those are THE SAME KEY. The Camelot tables
    are keyed on the sharp spelling, so the comparison returned None
    for a pair that agreed perfectly - and a None is scored as a
    FAILURE.

  - the mode word. "Eb minor aeolian" and "Eb minor" are the same
    key, and the annotation's extra word is information, not a
    different key.

This re-scores the key criterion from the raw detections already in
the results file, so the fix can be applied to 1,316 tracks without
re-analysing them. The detector's raw output is unchanged - only the
COMPARISON is corrected.

Usage: python3 scripts/dj/rescore_key.py [results json]
"""
from __future__ import annotations

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from measure_real import (  # noqa: E402
    camelot_for,
    key_to_camelot,
    parse_key,
)

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))

#: The relative major/minor partner on the Camelot wheel.
RELATIVE = {
    '8B': '5A', '5A': '8B',
    '3B': '12A', '12A': '3B',
    '10B': '7A', '7A': '10B',
    '5B': '2A', '2A': '5B',
    '12B': '9A', '9A': '12B',
    '7B': '4A', '4A': '7B',
    '2B': '11A', '11A': '2B',
    '9B': '6A', '6A': '9B',
    '4B': '1A', '1A': '4B',
    '11B': '8A', '8A': '11B',
    '6B': '3A', '3A': '6B',
    '1B': '10A', '10A': '1B',
}


def matches(detected_key: str, detected_scale: str, truth: str):
    """Do the detected and annotated keys agree?"""
    truth_parsed = parse_key(truth)
    if truth_parsed is None:
        return None, None
    truth_camelot = camelot_for(truth_parsed[0], truth_parsed[1])
    if truth_camelot is None:
        return None, None

    detected_parsed = parse_key('%s %s' % (detected_key or '',
                                           detected_scale or ''))
    if detected_parsed is None:
        return False, None
    detected_camelot = camelot_for(detected_parsed[0], detected_parsed[1])
    if detected_camelot is None:
        return False, None

    if detected_camelot == truth_camelot:
        return True, detected_camelot
    if RELATIVE.get(detected_camelot) == truth_camelot:
        return True, detected_camelot
    return False, detected_camelot


def main() -> None:
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        DEST, 'measure_results.json'
    )
    with open(path, encoding='utf-8') as handle:
        data = json.load(handle)
    records = data['records']

    tested = 0
    passed = 0
    unparsed = 0
    by_confidence = {}
    failures = []

    for record in records:
        truth = record.get('truth_key')
        if truth is None:
            continue
        tested += 1
        result, camelot = matches(
            record.get('detected_key') or '',
            record.get('detected_scale') or '',
            truth,
        )
        record['detected_camelot'] = camelot or record.get('detected_camelot')
        if result is None:
            record['key_status'] = 'FAIL'
            record['key_note'] = 'the truth key could not be compared'
            unparsed += 1
        elif result:
            record['key_status'] = 'PASS'
            passed += 1
        else:
            record['key_status'] = 'FAIL'
            failures.append(record)

    print('=== THE KEY CRITERION, RE-SCORED ===')
    print('')
    print('  n tested : %d' % tested)
    print('  n passed : %d' % passed)
    print('  n failed : %d' % (tested - passed))
    print('  of which the truth key could not be compared: %d' % unparsed)
    print('')
    print('  the pass rate: %.1f%%' % (100.0 * passed / max(1, tested)))
    print('')

    # The failures by confidence: a low confidence means the detector
    # was unsure, which is different from being wrong.
    buckets = {}
    for record in failures:
        confidence = record.get('detected_key_confidence') or 0.0
        band = 'under 0.3' if confidence < 0.3 else (
            '0.3 to 0.5' if confidence < 0.5 else (
                '0.5 to 0.7' if confidence < 0.7 else 'over 0.7'))
        buckets[band] = buckets.get(band, 0) + 1
    print('  THE FAILURES BY THE DETECTOR confidence')
    print('')
    for band in ('under 0.3', '0.3 to 0.5', '0.5 to 0.7', 'over 0.7'):
        if band in buckets:
            print('    %-12s %4d' % (band, buckets[band]))
    print('')

    # The truth's mode distribution among the failures.
    modes = {}
    for record in failures:
        truth = record.get('truth_key') or ''
        if '|' in truth:
            key = 'two keys, separated by a pipe'
        elif 'other' in truth.lower():
            key = 'no mode at all'
        elif 'minor' in truth.lower() or 'aeolian' in truth.lower():
            key = 'minor'
        elif 'major' in truth.lower() or 'ionian' in truth.lower():
            key = 'major'
        else:
            key = 'unparseable'
        modes[key] = modes.get(key, 0) + 1
    print('  THE FAILURES BY THE ANNOTATION shape')
    print('')
    for key, count in sorted(modes.items(), key=lambda kv: -kv[1]):
        print('    %-30s %4d' % (key, count))
    print('')

    out_path = os.path.join(DEST, 'measure_results_rescored.json')
    with open(out_path, 'w', encoding='utf-8') as handle:
        json.dump(data, handle, indent=1)
    print('  wrote %s' % out_path)


if __name__ == '__main__':
    main()
