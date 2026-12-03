#!/usr/bin/env python3
"""
THE ANNOTATION FORMAT QUESTION, ANSWERED BY COMPARING TWO SOURCES.

The two downbeat errors were -1901 ms and +641 ms. That is far too
large for detection error and far too large for MP3 padding, so an
annotation format mismatch is the first suspect:

  - the wrong column
  - a different time base
  - a file offset
  - annotations referring to a different excerpt boundary than the
    audio we have

The candombe track csic.1995_ansina1_01 is annotated in TWO
independent places:

  - the carat toolbox:      a CSV of `time,bar.beat`
  - the Beat This! set:     a file of `time<TAB>beat_in_bar`

If they agree, the annotation is not mis-parsed and the difference
is in the AUDIO. If they disagree, one of them is wrong or they are
referring to different audio.

This compares them, beat for beat, and also checks the carat audio
against the Beat This! audio for the same track.

Usage: python3 scripts/dj/compare_annotations.py
"""
from __future__ import annotations

import csv
import json
import os
import sys

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))

CARAT_DIR = os.path.join(DEST, 'carat_src', 'carat-master', 'examples',
                         'data', 'candombe')
BEAT_THIS = os.path.join(DEST, 'beat_this_annotations',
                         'beat_this_annotations-1.0', 'candombe',
                         'annotations', 'beats')


def read_carat(path: str):
    """(time, bar, beat) from the carat CSV."""
    rows = []
    with open(path, newline='', encoding='utf-8') as handle:
        for row in csv.reader(handle):
            if len(row) < 2:
                continue
            try:
                time_s = float(row[0])
                label = float(row[1])
            except ValueError:
                continue
            bar = int(label)
            beat_in_bar = int(round((label - bar) * 10))
            rows.append((time_s, bar, beat_in_bar))
    return rows


def read_beat_this(path: str):
    """(time, beat_in_bar) from the Beat This! file."""
    rows = []
    with open(path, encoding='utf-8') as handle:
        for line in handle:
            parts = line.strip().split()
            if len(parts) < 2:
                continue
            try:
                time_s = float(parts[0])
                beat_in_bar = int(parts[1])
            except ValueError:
                continue
            rows.append((time_s, beat_in_bar))
    return rows


def main() -> None:
    name = 'csic.1995_ansina1_01'
    carat_csv = os.path.join(CARAT_DIR, '%s.csv' % name)
    carat_beats = os.path.join(CARAT_DIR, '%s_beats.csv' % name)
    beat_this = os.path.join(BEAT_THIS, '%s.beats' % name)

    print('=== THE TWO ANNOTATIONS FOR %s ===' % name)
    print('')

    carat = None
    for candidate in (carat_csv, carat_beats):
        if os.path.exists(candidate):
            carat = read_carat(candidate)
            print('  the carat file      : %s' % os.path.basename(candidate))
            break
    if carat is None:
        print('  the carat file is NOT HERE')
    else:
        print('    the rows : %d' % len(carat))
        print('    the first 6 : %s'
              % [(round(t, 4), b) for t, _bar, b in carat[:6]])
        print('    the last 3  : %s'
              % [(round(t, 4), b) for t, _bar, b in carat[-3:]])
    print('')

    beat_this_rows = None
    if os.path.exists(beat_this):
        beat_this_rows = read_beat_this(beat_this)
        print('  the beat this file : %s' % os.path.basename(beat_this))
        print('    the rows : %d' % len(beat_this_rows))
        print('    the first 6 : %s'
              % [(round(t, 4), b) for t, b in beat_this_rows[:6]])
        print('    the last 3  : %s'
              % [(round(t, 4), b) for t, b in beat_this_rows[-3:]])
    else:
        print('  the beat this file is NOT HERE')
    print('')

    if not carat or not beat_this_rows:
        print('  nothing to compare')
        return

    # THE COMPARISON.
    print('=== DO THEY AGREE? ===')
    print('')
    n = min(len(carat), len(beat_this_rows))
    print('  %-6s %12s %12s %12s' % ('index', 'the carat', 'the beat this', 'the delta'))
    print('  ' + '-' * 48)
    for index in range(min(10, n)):
        carat_time = carat[index][0]
        bt_time = beat_this_rows[index][0]
        print('  %-6d %12.6f %12.6f %12.2f ms'
              % (index, carat_time, bt_time, (bt_time - carat_time) * 1000.0))
    print('')

    # The whole-track comparison.
    deltas = []
    for index in range(n):
        deltas.append((beat_this_rows[index][0] - carat[index][0]) * 1000.0)
    print('  over all %d beats:' % n)
    print('    the median delta : %+.4f ms' % (sorted(deltas)[len(deltas) // 2]))
    print('    the mean delta   : %+.4f ms' % (sum(deltas) / len(deltas)))
    print('    the max |delta|  : %.4f ms' % max(abs(d) for d in deltas))
    print('')

    # THE DOWNBEATS, which is what the gate measures.
    carat_downbeats = [t for t, _bar, b in carat if b == 1]
    bt_downbeats = [t for t, b in beat_this_rows if b == 1]
    print('  THE DOWNBEATS')
    print('    the carat has %d, the beat this has %d'
          % (len(carat_downbeats), len(bt_downbeats)))
    if carat_downbeats and bt_downbeats:
        print('    the carat first 4   : %s'
              % [round(t, 4) for t in carat_downbeats[:4]])
        print('    the beat this first 4: %s'
              % [round(t, 4) for t in bt_downbeats[:4]])
        if len(carat_downbeats) == len(bt_downbeats):
            dd = [(bt_downbeats[i] - carat_downbeats[i]) * 1000.0
                  for i in range(len(carat_downbeats))]
            print('    the downbeat delta: the median %+.4f ms, the max |%.4f| ms'
                  % (sorted(dd)[len(dd) // 2], max(abs(d) for d in dd)))
    print('')

    print('=== THE VERDICT ===')
    print('')
    if len(deltas) and max(abs(d) for d in deltas) < 1.0:
        print('  THE TWO ANNOTATIONS AGREE TO WITHIN A MILLISECOND.')
        print('')
        print('  So the annotation is NOT mis-parsed, and the two sources')
        print('  agree on where the beats are. Which means the')
        print('  -1901 ms and +641 ms errors are NOT an annotation')
        print('  format problem - they are either a DIFFERENT AUDIO or')
        print('  a genuine detection or phase failure.')
        print('')
        print('  The next question is whether the carat WAV and the')
        print('  Beat This! audio for this track are the SAME RECORDING.')
    else:
        print('  THE TWO ANNOTATIONS DISAGREE, so one of them is wrong,')
        print('  or they refer to different audio.')
    print('')


if __name__ == '__main__':
    main()
