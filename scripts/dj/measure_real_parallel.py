#!/usr/bin/env python3
"""
MEASURE THE REAL TRACKS, IN PARALLEL.

The single-process measurement takes about 8 seconds per track, which
is 4.5 hours for 1,982 tracks. The M2 Ultra has enough cores to do
it in a fraction of that, so the work is split across processes.

Each worker takes a SLICE of the table, measures its tracks, and
writes its own results file. This script runs them all and merges
the results.

Usage: python3 scripts/dj/measure_real_parallel.py [--workers N]
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from typing import Any, Dict, List

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--workers', type=int, default=8)
    parser.add_argument('--table', default=os.path.join(DEST, 'track_table.json'))
    parser.add_argument('--out', default=os.path.join(DEST, 'measure_results.json'))
    args = parser.parse_args()

    with open(args.table, encoding='utf-8') as handle:
        rows = json.load(handle)
    total = len(rows)
    print('=== %d TRACKS, ACROSS %d WORKERS ===' % (total, args.workers))
    print('')

    # Each worker gets a contiguous slice, so each one has a
    # representative mix of datasets rather than one dataset.
    slices: List[List[int]] = []
    for worker in range(args.workers):
        indices = list(range(worker, total, args.workers))
        slices.append(indices)

    started = time.time()
    processes = []
    for worker, indices in enumerate(slices):
        if not indices:
            continue
        slice_path = os.path.join(
            DEST, 'measure_slice_%d.json' % worker
        )
        with open(slice_path, 'w', encoding='utf-8') as handle:
            json.dump(indices, handle)
        out_path = os.path.join(DEST, 'measure_results_%d.json' % worker)
        command = [
            sys.executable, os.path.join(HERE, 'measure_real.py'),
            '--table', args.table,
            '--out', out_path,
            '--slice', slice_path,
        ]
        log_path = os.path.join(DEST, 'measure_worker_%d.log' % worker)
        log = open(log_path, 'w', encoding='utf-8')
        process = subprocess.Popen(
            command, stdout=log, stderr=subprocess.STDOUT, cwd=HERE
        )
        processes.append((worker, process, log, out_path))
        print('  worker %d: %d tracks' % (worker, len(indices)))

    print('')
    print('  waiting ...')
    for worker, process, log, out_path in processes:
        process.wait()
        log.close()
        status = 'ok' if process.returncode == 0 else (
            'exit %d (failures, which is expected)' % process.returncode
        )
        print('    worker %d finished: %s' % (worker, status))

    # Merge.
    print('')
    print('=== MERGING ===')
    all_records: List[Dict[str, Any]] = []
    for worker, process, log, out_path in processes:
        if not os.path.exists(out_path):
            continue
        with open(out_path, encoding='utf-8') as handle:
            data = json.load(handle)
        all_records.extend(data.get('records', []))
    print('  %d records merged' % len(all_records))

    with open(args.out, 'w', encoding='utf-8') as handle:
        json.dump({'records': all_records}, handle, indent=1)
    print('  wrote %s' % args.out)

    # The summary, from the merged records.
    from measure_real import build_criteria, print_criterion_tables, \
        print_dataset_offsets, print_per_category

    criteria = build_criteria(all_records)
    print('')
    print_dataset_offsets(all_records)
    print_criterion_tables(all_records, criteria)
    print_per_category(all_records, criteria)

    elapsed = time.time() - started
    print('=== THE TOTALS ===')
    for name in ('bpm', 'key', 'downbeat'):
        result = criteria[name]
        print('  %-34s %4d/%-4d passed, %d failed'
              % (result.name.split(' (')[0], result.n_passed,
                 result.n_tested, result.n_failed))
    print('')
    print('  the wall clock: %.0f s (%.1f min)' % (elapsed, elapsed / 60.0))
    print('')


if __name__ == '__main__':
    main()
