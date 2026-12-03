#!/usr/bin/env python3
"""
LOOK AT THE ZENODO CANDIDATES THAT CARRY DOWNBEAT ANNOTATIONS.

Two came out of the MIREX search:

  13922116  "Beat This! Spectrograms for Beat and Downbeat Tracking"
            with beat_this_annotations.zip
  4245490   "ASAP: A dataset of aligned scores and performances"

The first is the more likely one: it is about BEAT AND DOWNBEAT
TRACKING, and its annotations file is named for exactly that.

This prints what is actually in each record - the licence, the
description, and every file with its size and checksum - so the
decision is made on evidence.

Usage: python3 scripts/dj/inspect_candidates.py [record id ...]
"""
from __future__ import annotations

import json
import sys
import urllib.request

USER_AGENT = 'bahrainnights-dj-harness/1.0'

CANDIDATES = ['13922116', '4245490']


def show(record_id: str) -> None:
    url = 'https://zenodo.org/api/records/%s' % record_id
    request = urllib.request.Request(
        url, headers={'User-Agent': USER_AGENT}
    )
    print('=' * 78)
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            data = json.loads(response.read().decode('utf-8'))
    except Exception as error:
        print('ZENODO %s: FAILED - %s: %s'
              % (record_id, type(error).__name__, error))
        print('')
        return

    metadata = data.get('metadata', {})
    print('ZENODO RECORD %s' % record_id)
    print('  title     : %s' % metadata.get('title'))
    print('  licence   : %s'
          % (metadata.get('license') or {}).get('id'))
    print('  published : %s' % metadata.get('publication_date'))
    print('  doi       : %s' % data.get('doi'))
    description = (metadata.get('description') or '').replace(
        '<p>', '\n').replace('</p>', '\n'
    )
    import re
    description = re.sub(r'<[^>]+>', ' ', description)
    description = re.sub(r'\s+', ' ', description).strip()
    print('')
    print('  THE DESCRIPTION')
    print('    %s' % description[:1400])
    print('')
    print('  THE FILES')
    total = 0
    for entry in data.get('files', []):
        size = entry.get('size') or 0
        total += size
        print('    %-46s %13s' % (entry.get('key'), size))
        print('      checksum : %s' % (entry.get('checksum') or ''))
        link = entry.get('links', {}).get('self')
        if link:
            print('      url      : %s' % link)
    print('')
    print('  the total: %d bytes (%.1f MB)'
          % (total, total / 1048576.0))
    print('')


def main() -> None:
    records = sys.argv[1:] or CANDIDATES
    for record_id in records:
        show(record_id)


if __name__ == '__main__':
    main()
