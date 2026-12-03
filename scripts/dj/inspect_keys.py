#!/usr/bin/env python3
"""
THE KEYS OF THE METADATA, ACROSS EVERY FILE.

This prints the union of the keys, and how many files carry each one,
so the schema is built from the real data. It also prints the BEAT and
TEMPO fields of a few files, which is where the annotations live.

Usage: python3 scripts/dj/inspect_keys.py [archive name]
"""
import collections
import json
import os
import sys
import zipfile

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))

#: The keys that are not interesting for the schema.
BORING = {
    'images', 'artists', 'genres', 'label', 'mix', 'preview', 'type',
    'exclusive', 'duration', 'title', 'id', 'name', 'slug', 'url',
    'width', 'height', 'mp4', 'mp3', 'offset', 'start', 'end',
    'milliseconds', 'minutes', 'large', 'small', 'medium', 'dynamic',
    'related', 'links', 'packages', 'product', 'publish', 'charts',
}


def flatten(prefix: str, value, out: dict) -> None:
    """Every leaf path in a nested structure."""
    if isinstance(value, dict):
        for key, inner in value.items():
            flatten('%s.%s' % (prefix, key) if prefix else key, inner, out)
    elif isinstance(value, list):
        if value and isinstance(value[0], (dict, list)):
            flatten('%s[0]' % prefix, value[0], out)
        else:
            out[prefix] = value
    else:
        out[prefix] = value


def main() -> None:
    name = sys.argv[1] if len(sys.argv) > 1 else 'giantsteps_plus_metadata.zip'
    path = os.path.join(DEST, name)

    key_counts = collections.Counter()
    samples = []
    total = 0

    with zipfile.ZipFile(path) as archive:
        entries = [
            e for e in archive.namelist()
            if e.endswith('.json') and not e.startswith('__MACOSX')
        ]
        for entry in entries:
            with archive.open(entry) as handle:
                raw = handle.read()
            try:
                data = json.loads(raw.decode('utf-8', 'replace'))
            except Exception:
                continue
            total += 1
            flat = {}
            flatten('', data, flat)
            for key in flat:
                key_counts[key] += 1
            if len(samples) < 3:
                samples.append((entry, flat))

    print('=== %s ===' % name)
    print('  %d files parsed' % total)
    print('')
    print('  THE KEYS, AND HOW MANY FILES CARRY THEM')
    print('')
    for key, count in sorted(key_counts.items()):
        head = key.split('.')[0]
        if head in BORING and '.' not in key:
            continue
        print('    %-52s %5d  (%d%%)'
              % (key, count, int(100.0 * count / max(1, total))))
    print('')

    print('  THE NON-BORING LEAVES OF THREE FILES')
    print('')
    for entry, flat in samples:
        print('    --- %s ---' % entry)
        for key, value in sorted(flat.items()):
            head = key.split('.')[0]
            if head in BORING and '.' not in key:
                continue
            text = str(value)
            if len(text) > 220:
                text = text[:220] + '...'
            print('      %-46s %s' % (key, text))
        print('')


if __name__ == '__main__':
    main()
