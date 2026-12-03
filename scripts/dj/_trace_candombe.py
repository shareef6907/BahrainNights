#!/usr/bin/env python3
"""
TRACE THE CANDOMBE BUILDER.

The table says 0 candombe tracks, and the "no audio" message did not
print, which means the builder is not seeing the CSV files at all.
This walks the same path the builder walks and prints what it finds
at each step.

Usage: python3 scripts/dj/_trace_candombe.py
"""
import os

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))
base = os.path.join(DEST, 'carat_src', 'carat-master', 'examples',
                    'data', 'candombe')

print('=== THE PATH THE BUILDER USES ===')
print('  %s' % base)
print('  it exists: %s' % os.path.isdir(base))
print('')

if os.path.isdir(base):
    names = os.listdir(base)
    print('  os.listdir gives %d entries:' % len(names))
    for name in names:
        print('    %s' % name)
    print('')
    csvs = [n for n in names if n.endswith('.csv')]
    print('  the csv files: %d' % len(csvs))
    for name in csvs:
        print('    %s' % name)
    print('')
    print('  the filter in the builder excludes _onsets.csv:')
    kept = [n for n in csvs if not n.endswith('_onsets.csv')]
    print('    %d kept: %s' % (len(kept), kept))
else:
    print('  THE DIRECTORY IS NOT THERE')
    print('')
    print('  what IS under carat_src:')
    for name in sorted(os.listdir(os.path.join(DEST, 'carat_src'))):
        print('    %s' % name)
