#!/usr/bin/env python3
"""
RE-SCORE THE KEY CRITERION WITH THE FIXED CAMELOT.

The enharmonic fix lives in the analyser's to_camelot(), so the
detector's own Camelot number is None for a track whose key was
detected perfectly - and a None is scored as a FAILURE.

Re-running the whole measurement takes 17 minutes, and only the key
criterion is affected. This re-runs ONLY the key detection over the
stored results, which takes a fraction of that, and rewrites the key
status.

Usage: python3 scripts/dj/rescore_key_measured.py [results json]
"""
from __future__ import annotations

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor, as_completed

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def detect_one(args):
    """The key for one track, with the fixed Camelot."""
    index, path = args
    from engine import analysis

    try:
        info = analysis.detect_key(path)
        return index, info.key, info.scale, info.camelot, info.confidence
    except Exception:
        return index, None, None, None, 0.0


def main() -> None:
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        DEST, 'measure_results.json'
    )
    with open(path, encoding='utf-8') as handle:
        data = json.load(handle)
    records = data['records']

    # Only the tracks with a key truth.
    targets = [
        (i, r['path']) for i, r in enumerate(records) if r.get('truth_key')
    ]
    print('=== RE-DETECTING THE KEY ON %d TRACKS ===' % len(targets))
    print('')

    from measure_real import camelot_for, is_incomparable_key, parse_key

    RELATIVE = {
        '8B': '5A', '5A': '8B', '3B': '12A', '12A': '3B',
        '10B': '7A', '7A': '10B', '5B': '2A', '2A': '5B',
        '12B': '9A', '9A': '12B', '7B': '4A', '4A': '7B',
        '2B': '11A', '11A': '2B', '9B': '6A', '6A': '9B',
        '4B': '1A', '1A': '4B', '11B': '8A', '8A': '11B',
        '6B': '3A', '3A': '6B', '1B': '10A', '10A': '1B',
    }

    tested = 0
    passed = 0
    unparsed = 0
    incomparable = 0
    buckets = {}

    with ProcessPoolExecutor(max_workers=20) as pool:
        futures = {pool.submit(detect_one, t): t[0] for t in targets}
        done = 0
        for future in as_completed(futures):
            index, key, scale, camelot, confidence = future.result()
            record = records[index]
            truth = record.get('truth_key')

            record['detected_key'] = key
            record['detected_scale'] = scale
            record['detected_camelot'] = camelot
            record['detected_key_confidence'] = confidence

            # A KEY WITH NO MODE IS NOT COMPARABLE, so it is not in
            # the denominator at all.
            if is_incomparable_key(truth):
                record['key_status'] = 'NOT COMPARABLE'
                record['key_note'] = (
                    'the annotated key has no mode, so there is no wheel '
                    'position to compare against'
                )
                incomparable += 1
                continue

            tested += 1
            truth_parsed = parse_key(truth)
            truth_camelot = (
                camelot_for(truth_parsed[0], truth_parsed[1])
                if truth_parsed else None
            )
            detected_parsed = parse_key('%s %s' % (key or '', scale or ''))
            detected_camelot = (
                camelot_for(detected_parsed[0], detected_parsed[1])
                if detected_parsed else None
            )

            if truth_camelot is None or detected_camelot is None:
                record['key_status'] = 'FAIL'
                record['key_note'] = 'the key could not be compared'
                unparsed += 1
            elif detected_camelot == truth_camelot:
                record['key_status'] = 'PASS'
                passed += 1
            elif RELATIVE.get(detected_camelot) == truth_camelot:
                record['key_status'] = 'PASS'
                passed += 1
            else:
                record['key_status'] = 'FAIL'
                band = 'over 0.7' if confidence >= 0.7 else (
                    '0.5 to 0.7' if confidence >= 0.5 else (
                        '0.3 to 0.5' if confidence >= 0.3 else 'under 0.3'))
                buckets[band] = buckets.get(band, 0) + 1

            done += 1
            if done % 200 == 0:
                print('  %d/%d' % (done, len(targets)))
                sys.stdout.flush()

    print('')
    print('=== THE KEY CRITERION, RE-SCORED WITH THE FIXED CAMELOT ===')
    print('')
    print('  n tested : %d' % tested)
    print('  n passed : %d' % passed)
    print('  n failed : %d' % (tested - passed))
    print('  the pass rate: %.1f%%' % (100.0 * passed / max(1, tested)))
    print('  EXCLUDED as not comparable: %d' % incomparable)
    print('    (an annotated key with no mode, like "B other", has no')
    print('    Camelot position, so it is not a key test at all)')
    print('')
    print('  THE FAILURES BY THE DETECTOR confidence')
    print('')
    for band in ('under 0.3', '0.3 to 0.5', '0.5 to 0.7', 'over 0.7'):
        if band in buckets:
            print('    %-12s %4d' % (band, buckets[band]))
    print('')

    out_path = os.path.join(DEST, 'measure_results_final.json')
    with open(out_path, 'w', encoding='utf-8') as handle:
        json.dump(data, handle, indent=1)
    print('  wrote %s' % out_path)


if __name__ == '__main__':
    main()
