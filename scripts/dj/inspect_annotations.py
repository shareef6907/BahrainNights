#!/usr/bin/env python3
"""
WHAT IS IN THE ANNOTATIONS?

Reads the downloaded annotation files and prints their structure, so
the normalisation schema can be built against what is ACTUALLY there
rather than what the paper says is there.

Usage: python3 scripts/dj/inspect_annotations.py
"""
import csv
import io
import os
import sys
import zipfile

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))


def show_zip(name: str, limit: int = 6) -> None:
    path = os.path.join(DEST, name)
    if not os.path.exists(path):
        print('  %s is NOT HERE' % name)
        return
    print('  %s' % name)
    try:
        with zipfile.ZipFile(path) as archive:
            names = archive.namelist()
            print('    %d entries' % len(names))
            for entry in names[:limit]:
                info = archive.getinfo(entry)
                print('      %-50s %10d bytes' % (entry[:50], info.file_size))
            if len(names) > limit:
                print('      ... and %d more' % (len(names) - limit))
            # The first text file, and its head.
            for entry in names:
                if entry.lower().endswith(('.csv', '.txt')):
                    with archive.open(entry) as handle:
                        text = handle.read(3000).decode('utf-8', 'replace')
                    print('    --- the head of %s ---' % entry)
                    for line in text.splitlines()[:5]:
                        print('      %s' % line[:150])
                    break
    except Exception as error:
        print('    ERROR: %s' % error)
    print('')


def main() -> None:
    print('=== THE ANNOTATION ARCHIVES ===')
    print('')
    for name in [
        'giantsteps_plus_keys.zip',
        'giantsteps_plus_metadata.zip',
        'beatport_edm_keys.zip',
        'beatport_edm_metadata.zip',
    ]:
        show_zip(name)


if __name__ == '__main__':
    main()
