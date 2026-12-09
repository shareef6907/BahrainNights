#!/usr/bin/env python3
"""
PRINT THE MEASUREMENT TABLES FROM A RESULTS FILE.

The results are already computed, so this only reads them and prints
the per-criterion and per-category tables.

Usage: python3 scripts/dj/report_results.py [results json]
"""
from __future__ import annotations

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from measure_real import (  # noqa: E402
    build_criteria,
    print_criterion_tables,
    print_dataset_offsets,
    print_per_category,
)

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def main() -> None:
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        DEST, 'measure_results.json'
    )
    with open(path, encoding='utf-8') as handle:
        records = json.load(handle)['records']

    print('=== %d TRACKS MEASURED ===' % len(records))
    print('')
    criteria = build_criteria(records)
    print_dataset_offsets(records)
    print_criterion_tables(records, criteria)
    print_per_category(records, criteria)

    print('=== THE TOTALS ===')
    for name in ('bpm', 'key', 'downbeat'):
        result = criteria[name]
        print('  %-34s %4d/%-4d passed, %d failed'
              % (result.name.split(' (')[0], result.n_passed,
                 result.n_tested, result.n_failed))
    print('')


if __name__ == '__main__':
    main()
