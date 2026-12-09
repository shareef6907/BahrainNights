#!/usr/bin/env python3
"""
FIND THE CANDOMBE DATASET.

The brief names "Candombe (Uruguayan candombe drumming)" with beat and
downbeat annotations on dense live polyrhythmic percussion - the
closest free proxy to the afro house problem.

This searches the GitHub API for the repository. No account is needed
for a public search.

Usage: python3 scripts/dj/find_candombe.py
"""
import json
import sys
import urllib.parse
import urllib.request


def search(query: str) -> None:
    url = 'https://api.github.com/search/repositories?q=%s&per_page=10' % (
        urllib.parse.quote(query)
    )
    request = urllib.request.Request(
        url,
        headers={
            'User-Agent': 'bahrainnights-dj-harness/1.0',
            'Accept': 'application/vnd.github+json',
        },
    )
    print('--- %s ---' % query)
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            data = json.loads(response.read().decode('utf-8'))
    except Exception as error:
        print('  SEARCH FAILED: %s' % error)
        print('')
        return

    if 'items' not in data:
        print('  no items key: %s' % str(data)[:300])
        print('')
        return

    print('  %d results' % data.get('total_count', 0))
    for item in data.get('items', [])[:10]:
        print('    %-46s %s' % (item.get('full_name'), item.get('description')))
    print('')


def main() -> None:
    for query in [
        'candombe',
        'candombe annotations',
        'candombe beat downbeat',
        'candombe dataset downbeat annotation',
    ]:
        search(query)


if __name__ == '__main__':
    main()
