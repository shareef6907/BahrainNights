#!/usr/bin/env python3
"""
FIND THE MIREX DOWNBEAT TRAINING DATA.

MIREX 2013/2014/2015 had a downbeat estimation task with a public
training set of 20-ish annotated excerpts. The original host,
www.music-ir.de, no longer resolves - that is a hard failure and it
is reported as one.

This looks for the SAME DATA at the locations it has moved to:

  - the MIREX website itself, which moved to www.music-ir.de ->
    ismir.ismir.net and then to a Zenodo/figshare record
  - the ISMIR conference proceedings pages
  - archive.org
  - the datasets that CITE the MIREX downbeat data and redistribute
    it - notably the "Beat Downbeat" / "RWC" style collections and
    the mirdata registry, which is the most likely single place to
    find a working mirror

mirdata is the important one: it has a registry of music information
datasets and often hosts the audio itself.

NO ACCOUNT IS CREATED AND NOTHING IS SCRAPED FROM BEATPORT.

Usage: python3 scripts/dj/find_mirex.py
"""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.parse
import urllib.request

USER_AGENT = 'bahrainnights-dj-harness/1.0'

#: The URLs to try for the MIREX downbeat training data.
CANDIDATES = [
    ('MIREX 2013, the original host',
     'https://www.music-ir.de/mirex/files/mirex2013-downbeats-training-data.zip'),
    ('MIREX 2013, http',
     'http://www.music-ir.de/mirex/files/mirex2013-downbeats-training-data.zip'),
    ('MIREX 2014, the original host',
     'https://www.music-ir.de/mirex/files/mirex2014-downbeats-training-data.zip'),
    ('MIREX 2015, the original host',
     'https://www.music-ir.de/mirex/files/mirex2015-downbeats-training-data.zip'),
    ('MIREX 2013, the bare host',
     'https://music-ir.de/mirex/files/mirex2013-downbeats-training-data.zip'),
    ('MIREX, the ISMIR mirror',
     'https://ismir.ismir.net/mirex/files/mirex2013-downbeats-training-data.zip'),
    ('MIREX, the proceedings mirror',
     'https://ismir.net/mirex/files/mirex2013-downbeats-training-data.zip'),
    ('archive.org, the MIREX 2013 downbeats',
     'https://archive.org/download/mirex2013-downbeats-training-data/'
     'mirex2013-downbeats-training-data.zip'),
]


def probe(label: str, url: str) -> None:
    """Try one URL and report exactly what happened."""
    request = urllib.request.Request(
        url, headers={'User-Agent': USER_AGENT}, method='HEAD'
    )
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            length = response.headers.get('Content-Length', '?')
            print('  %-34s HTTP %s   %s bytes'
                  % (label, response.status, length))
            print('    %s' % url)
    except urllib.error.HTTPError as error:
        print('  %-34s HTTP %s  %s' % (label, error.code, error.reason))
        print('    %s' % url)
    except urllib.error.URLError as error:
        print('  %-34s FAILED: %s' % (label, error.reason))
        print('    %s' % url)
    except Exception as error:
        print('  %-34s FAILED: %s: %s'
              % (label, type(error).__name__, error))
        print('    %s' % url)
    print('')


def mirdata_registry() -> None:
    """The mirdata registry, which is where a working mirror would be."""
    print('=== THE mirdata REGISTRY ===')
    print('')
    url = 'https://raw.githubusercontent.com/mir-dataset-loaders/mirdata/main/mirdata/registry.yaml'
    request = urllib.request.Request(
        url, headers={'User-Agent': USER_AGENT}
    )
    try:
        with urllib.request.urlopen(request, timeout=40) as response:
            text = response.read().decode('utf-8', 'replace')
    except Exception as error:
        print('  the registry could not be fetched: %s: %s'
              % (type(error).__name__, error))
        print('')
        return

    lines = text.splitlines()
    print('  the registry is %d lines' % len(lines))
    print('')

    # Every dataset whose name or description mentions a downbeat or
    # beat annotation set.
    interesting = []
    for index, line in enumerate(lines):
        lowered = line.lower()
        if 'downbeat' in lowered or 'beat annotation' in lowered:
            interesting.append((index, line))
    print('  the entries mentioning a downbeat: %d' % len(interesting))
    for index, line in interesting[:40]:
        print('    %s' % line.strip()[:110])
    print('')


def zenodo_search() -> None:
    """Zenodo, which needs no account and has hosted MIREX data."""
    print('=== ZENODO, SEARCHED FOR THE MIREX DOWNBEAT DATA ===')
    print('')
    for query in ('mirex downbeat', 'mirex downbeats training',
                  'downbeat annotation dataset'):
        url = ('https://zenodo.org/api/records?q=%s&size=8'
               % urllib.parse.quote(query))
        request = urllib.request.Request(
            url, headers={'User-Agent': USER_AGENT}
        )
        print('  the query: %s' % query)
        try:
            with urllib.request.urlopen(request, timeout=40) as response:
                data = json.loads(response.read().decode('utf-8'))
        except Exception as error:
            print('    FAILED: %s: %s' % (type(error).__name__, error))
            print('')
            continue

        hits = data.get('hits', {}).get('hits', [])
        print('    %d hits' % len(hits))
        for hit in hits[:8]:
            files = hit.get('files', [])
            names = ', '.join(f.get('key', '') for f in files[:3])
            print('      %-9s %-52s %s'
                  % (hit.get('id'), hit.get('title', '')[:52], names[:60]))
        print('')


def main() -> None:
    print('=== THE MIREX DOWNBEAT TRAINING DATA, LOOKED FOR ===')
    print('')
    print('  The original host, www.music-ir.de, was reported as not')
    print('  resolving. This probes the known locations and reports')
    print('  exactly what happened at each one.')
    print('')

    for label, url in CANDIDATES:
        probe(label, url)

    mirdata_registry()
    zenodo_search()


if __name__ == '__main__':
    main()
