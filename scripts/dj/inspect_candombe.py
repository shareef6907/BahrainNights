#!/usr/bin/env python3
"""
WHAT IS IN THE CANDOMBE ANNOTATIONS?

The carat example data has two candombe recordings with beat
annotations. The format appears to be:

    time_seconds,beat_number

where beat_number is the beat's position in the bar - 1 is the
downbeat. If so, the annotations carry DOWNBEAT truth for free, which
is the criterion the key datasets cannot supply.

This confirms the format, counts the downbeats, and reports the
tempo.

Usage: python3 scripts/dj/inspect_candombe.py
"""
import csv
import os
import statistics
import sys

DEST = os.environ.get(
    'DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets')
)
BASE = os.path.join(DEST, 'carat_src', 'carat-master', 'examples',
                     'data', 'candombe')


def main() -> None:
    if not os.path.isdir(BASE):
        print('the carat example data is not at %s' % BASE)
        raise SystemExit(1)

    print('=== THE CANDOMBE ANNOTATIONS ===')
    print('')

    for name in sorted(os.listdir(BASE)):
        if not name.endswith('.csv'):
            continue
        path = os.path.join(BASE, name)
        print('--- %s ---' % name)

        rows = []
        with open(path, newline='', encoding='utf-8') as handle:
            for row in csv.reader(handle):
                if len(row) < 2:
                    continue
                try:
                    rows.append((float(row[0]), float(row[1])))
                except ValueError:
                    continue

        print('  %d rows' % len(rows))
        if not rows:
            print('')
            continue

        print('  the first 6 rows: %s'
              % [(round(t, 4), b) for t, b in rows[:6]])
        print('  the last 3 rows : %s'
              % [(round(t, 4), b) for t, b in rows[-3:]])

        times = [t for t, _ in rows]
        print('  the time span   : %.4f s to %.4f s (%.2f s)'
              % (times[0], times[-1], times[-1] - times[0]))

        # The beat numbers.
        numbers = sorted(set(b for _, b in rows))
        print('  the beat numbers present: %s' % numbers)
        downbeats = [t for t, b in rows if b == 1]
        print('  the downbeats (beat == 1): %d' % len(downbeats))
        if len(downbeats) > 2:
            bar_times = [downbeats[i + 1] - downbeats[i]
                         for i in range(len(downbeats) - 1)]
            print('  the bar length  : mean %.4f s  median %.4f s  min %.4f  max %.4f'
                  % (statistics.mean(bar_times), statistics.median(bar_times),
                     min(bar_times), max(bar_times)))
            print('  the implied tempo: %.2f BPM'
                  % (60.0 / statistics.median(bar_times) * 4))

        # The beat intervals, for the tempo.
        if len(times) > 2:
            intervals = [times[i + 1] - times[i] for i in range(len(times) - 1)]
            print('  the beat interval: mean %.4f s  median %.4f s'
                  % (statistics.mean(intervals), statistics.median(intervals)))
            print('  the implied tempo from the beats: %.2f BPM'
                  % (60.0 / statistics.median(intervals)))
        print('')

    print('=== THE AUDIO ===')
    for name in sorted(os.listdir(BASE)):
        if name.endswith('.wav'):
            path = os.path.join(BASE, name)
            print('  %-34s %10d bytes' % (name, os.path.getsize(path)))


if __name__ == '__main__':
    main()
