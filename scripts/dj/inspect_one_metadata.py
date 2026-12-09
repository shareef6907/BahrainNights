#!/usr/bin/env python3
"""
WHAT IS IN ONE METADATA JSON?

The GiantSteps and Beatport metadata archives hold one JSON per track.
This prints one in full, so the normalisation schema is built against
the real fields rather than a guess.

Usage: python3 scripts/dj/inspect_one_metadata.py [archive name]
"""
import json
import os
import sys
import zipfile

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def main() -> None:
    name = sys.argv[1] if len(sys.argv) > 1 else 'giantsteps_plus_metadata.zip'
    path = os.path.join(DEST, name)
    if not os.path.exists(path):
        print('%s is NOT HERE' % path)
        raise SystemExit(1)

    with zipfile.ZipFile(path) as archive:
        candidates = [
            e for e in archive.namelist()
            if e.endswith('.json') and not e.startswith('__MACOSX')
        ]
        print('=== %s ===' % name)
        print('  %d json files' % len(candidates))
        print('')

        # Two of them, so the shape is visible and the variation is too.
        for entry in candidates[:2]:
            print('--- %s ---' % entry)
            with archive.open(entry) as handle:
                raw = handle.read()
            try:
                data = json.loads(raw.decode('utf-8', 'replace'))
            except Exception as error:
                print('  NOT JSON: %s' % error)
                print('  the head: %s' % raw[:400])
                print('')
                continue

            print(json.dumps(data, indent=2)[:3000])
            print('')


if __name__ == '__main__':
    main()
