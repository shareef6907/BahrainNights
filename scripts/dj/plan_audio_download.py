#!/usr/bin/env python3
"""
PLAN THE AUDIO DOWNLOAD.

4,744 tracks carry downbeat truth, but the audio is large - the
Zenodo record has it in per-dataset archives:

    gtzan.zip             306944985    999 tracks
    candombe.zip         2072957923     35 tracks
    ballroom.zip         4780542478    685 tracks
    beatles.zip          6497097885    180 tracks
    ...

The gate is about DANCE MUSIC and about LIVE PERCUSSION, so the
priorities are:

  1. candombe - live polyrhythmic percussion, the closest free
     proxy to the afro house problem, and only 35 tracks but 2 GB.
  2. ballroom - ballroom dance music with beat AND downbeat
     annotations, 685 tracks, 4.8 GB.
  3. gtzan - a genre-varied set with downbeats, 999 tracks, 307 MB.
     The cheapest per track by far, and it has ROCK, POP and DANCE
     genres.

This prints the plan with the size and the projected cost, so the
choice is explicit.

Usage: python3 scripts/dj/plan_audio_download.py
"""
from __future__ import annotations

import json
import os
import sys
import urllib.request

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))
USER_AGENT = 'bahrainnights-dj-harness/1.0'
RECORD = '13922116'


def fetch_record() -> dict:
    url = 'https://zenodo.org/api/records/%s' % RECORD
    request = urllib.request.Request(
        url, headers={'User-Agent': USER_AGENT}
    )
    with urllib.request.urlopen(request, timeout=45) as response:
        return json.loads(response.read().decode('utf-8'))


def main() -> None:
    data = fetch_record()
    sizes = {}
    checksums = {}
    links = {}
    for entry in data.get('files', []):
        key = entry.get('key', '')
        name = key.replace('.zip', '')
        sizes[name] = entry.get('size') or 0
        checksums[name] = (entry.get('checksum') or '').replace('md5:', '')
        links[name] = (entry.get('links', {}).get('self') or '')

    # The annotation counts, from the local extraction.
    root = os.path.join(DEST, 'beat_this_annotations',
                        'beat_this_annotations-1.0')
    counts = {}
    if os.path.isdir(root):
        for dataset in sorted(os.listdir(root)):
            info = os.path.join(root, dataset, 'info.json')
            beats = os.path.join(root, dataset, 'annotations', 'beats')
            if not os.path.isdir(beats):
                continue
            has_downbeats = False
            if os.path.exists(info):
                try:
                    with open(info, encoding='utf-8') as fh:
                        has_downbeats = bool(
                            json.load(fh).get('has_downbeats', False)
                        )
                except Exception:
                    pass
            if not has_downbeats:
                continue
            counts[dataset] = len([
                f for f in os.listdir(beats) if f.endswith('.beats')
            ])

    print('=== THE AUDIO ARCHIVES, BY SIZE PER TRACK ===')
    print('')
    print('  %-14s %8s %13s %10s %12s'
          % ('the dataset', 'the tracks', 'the bytes', 'the MB', 'the MB/track'))
    print('  ' + '-' * 62)

    rows = []
    for name in sorted(counts, key=lambda n: sizes.get(n, 0) / max(1, counts[n])):
        size = sizes.get(name, 0)
        tracks = counts[name]
        if tracks == 0:
            continue
        rows.append((name, tracks, size))
        print('  %-14s %8d %13d %10.1f %12.2f'
              % (name, tracks, size, size / 1048576.0,
                 size / 1048576.0 / tracks))
    print('')

    print('=== THE PLAN, IN ORDER OF WHAT THE GATE NEEDS ===')
    print('')
    plan = [
        ('candombe', 'live polyrhythmic percussion - the closest free '
                     'proxy to the afro house problem'),
        ('ballroom', 'ballroom dance music, beat AND downbeat annotations, '
                     '685 tracks'),
        ('gtzan', 'a genre-varied set with downbeats, and the cheapest '
                  'per track by a factor of 15'),
        ('groove_midi', 'MIDI groove data, and it is SYNTHESISED so its '
                        'timing is exact'),
        ('jaah', 'jazz, and the downbeats were ADDED for this collection'),
    ]
    total = 0
    for name, why in plan:
        if name not in counts:
            continue
        size = sizes.get(name, 0)
        total += size
        print('  %-14s %4d tracks  %8.1f MB' % (name, counts[name], size / 1048576.0))
        print('    %s' % why)
        print('    the md5 : %s' % checksums.get(name, ''))
        print('    the url : %s' % links.get(name, ''))
        print('')

    print('  THE TOTAL FOR THE PLAN: %.1f GB' % (total / 1073741824.0))
    print('')


if __name__ == '__main__':
    main()
